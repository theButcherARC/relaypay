// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal ERC-20 interface, enough for tUSD8 transfers.
interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
}

/// @title RelayPools
/// @notice Group pools in tUSD8 on Aevum Testnet: the committee (ROSCA)
///         system and goal pools, with rules frozen at creation.
/// @dev Two modes, chosen by the creator at creation and never changeable:
///      - Committee: invited members each pay a fixed amount every cycle;
///        one member takes the whole pot each cycle, in list order, until
///        every member has received once. Joining locks a deposit of one
///        cycle's amount; a missed cycle is covered from that member's
///        deposit automatically, and a member whose deposit cannot cover
///        a miss is removed and recorded as a defaulter onchain.
///      - Goal: invited members collect toward a target (fixed or flexible
///        amounts). When the goal is reached the creator can close the
///        pool and the collected funds move to the creator. If the
///        deadline passes first, the creator's refund setting decides:
///        refunds allowed means members withdraw their own contributions;
///        no refund means the creator claims what was collected.
///      Joining a pool is the consent sign: the join transaction is signed
///      by the member's own wallet and records that they accepted the
///      pool's frozen rules. Nobody can contribute before joining.
///      Settings are set only at creation; there are no setters.
///      EVM target is Shanghai (Aevum has no Cancun opcodes).
contract RelayPools {
    uint256 public constant MIN_MEMBERS = 3;
    uint256 public constant MAX_MEMBERS = 20;
    uint256 public constant MIN_CYCLE_LENGTH = 60; // seconds, demos need short cycles

    IERC20 public immutable token;

    enum Mode {
        Committee,
        Goal
    }

    enum PoolStatus {
        Forming, // committee: waiting for all invited members to join
        Active,
        Completed,
        Closed // goal missed with refunds open, or fully settled after a removal-only end
    }

    struct Pool {
        address creator;
        Mode mode;
        PoolStatus status;
        uint256 perCycleAmount; // committee: fixed amount per member per cycle
        uint256 goalAmount; // goal: target total
        uint256 fixedAmount; // goal, fixed contributions: amount per contribution (0 when flexible)
        bool flexible; // goal only
        bool refundAllowed; // goal only; committee deposits always settle by the committee rules
        uint256 cycleLength; // committee: seconds per cycle
        uint256 deadline; // goal: end time
        uint256 currentCycle; // committee
        uint256 cycleStart; // committee
        uint256 totalCollected; // goal: running total held
        uint256 cycleCollected; // committee: funds actually in for the current cycle
        uint256 memberCount;
        uint256 joinedCount;
        uint256 cyclePaidCount; // committee: contributions counted in the current cycle
    }

    struct Member {
        bool invited;
        bool joined;
        bool defaulted;
        bool removed;
        uint256 consentAt; // join time, the signed consent record
        uint256 deposit; // committee: locked deposit still held
        uint256 contributedTotal; // goal: this member's total in, for refunds
        bool receivedPot; // committee
        bool refundTaken; // goal
    }

    Pool[] private pools;
    mapping(uint256 => address[]) private memberList;
    mapping(uint256 => mapping(address => Member)) private members;
    // committee: contributed[poolId][cycle][member]
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) private contributed;

    event PoolCreated(uint256 indexed id, address indexed creator, Mode mode);
    event MemberJoined(uint256 indexed id, address indexed member, uint256 consentAt);
    event Contribution(uint256 indexed id, address indexed member, uint256 amount);
    event CycleSettled(uint256 indexed id, uint256 indexed cycle, address indexed recipient, uint256 pot);
    event MissCoveredByDeposit(uint256 indexed id, address indexed member, uint256 amount);
    event DefaulterRecorded(uint256 indexed id, address indexed member);
    event DepositToppedUp(uint256 indexed id, address indexed member, uint256 amount);
    event PoolCompleted(uint256 indexed id);
    event GoalClosed(uint256 indexed id, address indexed creator, uint256 amount);
    event RefundWithdrawn(uint256 indexed id, address indexed member, uint256 amount);

    constructor(address token_) {
        require(token_ != address(0), "token zero");
        token = IERC20(token_);
    }

    // ------------------------------------------------------------- create

    function createCommitteePool(address[] calldata invited, uint256 perCycleAmount, uint256 cycleLength)
        external
        returns (uint256 id)
    {
        _checkInvited(invited);
        require(perCycleAmount > 0, "amount zero");
        require(cycleLength >= MIN_CYCLE_LENGTH, "cycle too short");
        id = pools.length;
        pools.push(
            Pool({
                creator: msg.sender,
                mode: Mode.Committee,
                status: PoolStatus.Forming,
                perCycleAmount: perCycleAmount,
                goalAmount: 0,
                fixedAmount: 0,
                flexible: false,
                refundAllowed: true,
                cycleLength: cycleLength,
                deadline: 0,
                currentCycle: 0,
                cycleStart: 0,
                totalCollected: 0,
                cycleCollected: 0,
                memberCount: invited.length,
                joinedCount: 0,
                cyclePaidCount: 0
            })
        );
        _invite(id, invited);
        emit PoolCreated(id, msg.sender, Mode.Committee);
    }

    function createGoalPool(
        address[] calldata invited,
        uint256 goalAmount,
        bool flexible,
        uint256 fixedAmount,
        bool refundAllowed,
        uint256 deadline
    ) external returns (uint256 id) {
        _checkInvited(invited);
        require(goalAmount > 0, "goal zero");
        if (!flexible) require(fixedAmount > 0, "fixed amount zero");
        require(deadline > block.timestamp, "deadline past");
        id = pools.length;
        pools.push(
            Pool({
                creator: msg.sender,
                mode: Mode.Goal,
                status: PoolStatus.Active,
                perCycleAmount: 0,
                goalAmount: goalAmount,
                fixedAmount: flexible ? 0 : fixedAmount,
                flexible: flexible,
                refundAllowed: refundAllowed,
                cycleLength: 0,
                deadline: deadline,
                currentCycle: 0,
                cycleStart: 0,
                totalCollected: 0,
                cycleCollected: 0,
                memberCount: invited.length,
                joinedCount: 0,
                cyclePaidCount: 0
            })
        );
        _invite(id, invited);
        emit PoolCreated(id, msg.sender, Mode.Goal);
    }

    function _checkInvited(address[] calldata invited) internal pure {
        require(invited.length >= MIN_MEMBERS && invited.length <= MAX_MEMBERS, "member count");
        for (uint256 i = 0; i < invited.length; i++) {
            require(invited[i] != address(0), "member zero");
            for (uint256 j = i + 1; j < invited.length; j++) {
                require(invited[i] != invited[j], "duplicate member");
            }
        }
    }

    function _invite(uint256 id, address[] calldata invited) internal {
        for (uint256 i = 0; i < invited.length; i++) {
            members[id][invited[i]].invited = true;
            memberList[id].push(invited[i]);
        }
    }

    // ------------------------------------------------------------- join (consent sign)

    /// @notice Join a pool. This transaction is the member's signed consent
    ///         to the pool's frozen rules. Committee members also lock a
    ///         deposit of one cycle's amount here (approve first).
    function joinPool(uint256 id) external {
        Pool storage p = _pool(id);
        Member storage m = members[id][msg.sender];
        require(m.invited, "not invited");
        require(!m.joined, "already joined");
        m.joined = true;
        m.consentAt = block.timestamp;
        p.joinedCount += 1;
        if (p.mode == Mode.Committee) {
            require(token.transferFrom(msg.sender, address(this), p.perCycleAmount), "deposit failed");
            m.deposit = p.perCycleAmount;
            if (p.joinedCount == p.memberCount) {
                p.status = PoolStatus.Active;
                p.cycleStart = block.timestamp;
            }
        }
        emit MemberJoined(id, msg.sender, m.consentAt);
    }

    // ------------------------------------------------------------- committee

    function contributeCommittee(uint256 id) external {
        Pool storage p = _pool(id);
        require(p.mode == Mode.Committee, "not committee");
        require(p.status == PoolStatus.Active, "not active");
        Member storage m = members[id][msg.sender];
        require(m.joined && !m.removed, "not a member");
        require(!contributed[id][p.currentCycle][msg.sender], "already paid");
        require(token.transferFrom(msg.sender, address(this), p.perCycleAmount), "pay failed");
        p.cycleCollected += p.perCycleAmount;
        _countContribution(id, p, msg.sender);
    }

    /// @notice Top up the deposit back to one full cycle amount after a
    ///         covered miss, so the next miss can also be covered.
    function topUpDeposit(uint256 id) external {
        Pool storage p = _pool(id);
        require(p.mode == Mode.Committee, "not committee");
        Member storage m = members[id][msg.sender];
        require(m.joined && !m.removed, "not a member");
        require(m.deposit < p.perCycleAmount, "deposit full");
        uint256 short = p.perCycleAmount - m.deposit;
        require(token.transferFrom(msg.sender, address(this), short), "topup failed");
        m.deposit = p.perCycleAmount;
        emit DepositToppedUp(id, msg.sender, short);
    }

    /// @notice After a cycle deadline, settle one member who has not paid.
    ///         Their deposit covers their share when it can; when it cannot,
    ///         they are removed and recorded as a defaulter.
    function markMissed(uint256 id, address member) external {
        Pool storage p = _pool(id);
        require(p.mode == Mode.Committee, "not committee");
        require(p.status == PoolStatus.Active, "not active");
        require(block.timestamp > p.cycleStart + p.cycleLength, "cycle open");
        Member storage m = members[id][member];
        require(m.joined && !m.removed, "not a member");
        require(!contributed[id][p.currentCycle][member], "already paid");
        if (m.deposit >= p.perCycleAmount) {
            m.deposit -= p.perCycleAmount;
            p.cycleCollected += p.perCycleAmount;
            emit MissCoveredByDeposit(id, member, p.perCycleAmount);
            _countContribution(id, p, member);
        } else {
            uint256 part = m.deposit;
            m.deposit = 0;
            m.removed = true;
            m.defaulted = true;
            emit DefaulterRecorded(id, member);
            if (part > 0) {
                // Partial cover counts toward the pot; the cycle settles
                // short by the uncovered difference, stated honestly.
                p.cycleCollected += part;
                emit MissCoveredByDeposit(id, member, part);
                contributed[id][p.currentCycle][member] = true;
                p.cyclePaidCount += 1;
            }
            _maybeSettleCycle(id, p);
        }
    }

    function _countContribution(uint256 id, Pool storage p, address member) internal {
        contributed[id][p.currentCycle][member] = true;
        p.cyclePaidCount += 1;
        emit Contribution(id, member, p.perCycleAmount);
        _maybeSettleCycle(id, p);
    }

    function _maybeSettleCycle(uint256 id, Pool storage p) internal {
        uint256 active = 0;
        for (uint256 i = 0; i < memberList[id].length; i++) {
            if (!members[id][memberList[id][i]].removed) active += 1;
        }
        if (active == 0) {
            p.status = PoolStatus.Closed;
            return;
        }
        if (p.cyclePaidCount < active) return;
        // The pot is exactly what this cycle collected: full shares by
        // transferFrom, deposit covers, and any part cover.
        uint256 pot = p.cycleCollected;
        p.cycleCollected = 0;
        address recipient = memberList[id][p.currentCycle];
        // If the recipient was removed as a defaulter, the pot goes to the
        // next non-removed member in order; if none exists the cycle is
        // skipped (funds stay for the completion settlement).
        if (members[id][recipient].removed) {
            recipient = _nextActive(id, p.currentCycle);
        }
        if (recipient != address(0)) {
            require(token.transfer(recipient, pot), "pot failed");
            members[id][recipient].receivedPot = true;
            emit CycleSettled(id, p.currentCycle, recipient, pot);
        }
        p.currentCycle += 1;
        p.cyclePaidCount = 0;
        p.cycleStart = block.timestamp;
        if (p.currentCycle >= p.memberCount) {
            _completeCommittee(id, p);
        }
    }

    function _nextActive(uint256 id, uint256 from) internal view returns (address) {
        address[] storage list = memberList[id];
        for (uint256 k = 1; k <= list.length; k++) {
            address cand = list[(from + k) % list.length];
            if (!members[id][cand].removed) return cand;
        }
        return address(0);
    }

    function _completeCommittee(uint256 id, Pool storage p) internal {
        p.status = PoolStatus.Completed;
        // Deposits settle: clean members get theirs back. A defaulter's
        // leftover deposit splits equally among the clean members.
        uint256 cleanCount = 0;
        uint256 defaulterLeftover = 0;
        address[] storage list = memberList[id];
        for (uint256 i = 0; i < list.length; i++) {
            Member storage m = members[id][list[i]];
            if (m.defaulted) {
                defaulterLeftover += m.deposit;
                m.deposit = 0;
            } else if (!m.removed) {
                cleanCount += 1;
            }
        }
        uint256 share = cleanCount > 0 ? defaulterLeftover / cleanCount : 0;
        for (uint256 i = 0; i < list.length; i++) {
            Member storage m = members[id][list[i]];
            if (!m.defaulted && !m.removed && m.deposit > 0) {
                uint256 back = m.deposit + share;
                m.deposit = 0;
                require(token.transfer(list[i], back), "deposit refund failed");
            } else if (!m.defaulted && !m.removed) {
                if (share > 0) require(token.transfer(list[i], share), "share failed");
            }
        }
        emit PoolCompleted(id);
    }

    // ------------------------------------------------------------- goal

    function contributeGoal(uint256 id, uint256 amount) external {
        Pool storage p = _pool(id);
        require(p.mode == Mode.Goal, "not goal");
        require(p.status == PoolStatus.Active, "not active");
        require(block.timestamp <= p.deadline, "pool ended");
        Member storage m = members[id][msg.sender];
        require(m.joined, "join first");
        if (p.flexible) {
            require(amount > 0, "amount zero");
        } else {
            require(amount == p.fixedAmount, "fixed amount only");
        }
        require(p.totalCollected + amount <= p.goalAmount, "over goal");
        require(token.transferFrom(msg.sender, address(this), amount), "pay failed");
        m.contributedTotal += amount;
        p.totalCollected += amount;
        emit Contribution(id, msg.sender, amount);
    }

    /// @notice Creator closes a goal pool: goal reached at any time, or the
    ///         deadline passed. Goal reached (or no-refund at deadline):
    ///         collected funds move to the creator. Refund at deadline:
    ///         the pool closes and members withdraw their own money.
    function closeGoalPool(uint256 id) external {
        Pool storage p = _pool(id);
        require(p.mode == Mode.Goal, "not goal");
        require(p.status == PoolStatus.Active, "not active");
        require(msg.sender == p.creator, "not creator");
        bool reached = p.totalCollected >= p.goalAmount;
        bool ended = block.timestamp > p.deadline;
        require(reached || ended, "still running");
        if (reached || !p.refundAllowed) {
            uint256 amount = p.totalCollected;
            p.totalCollected = 0;
            p.status = PoolStatus.Completed;
            if (amount > 0) require(token.transfer(p.creator, amount), "payout failed");
            emit GoalClosed(id, p.creator, amount);
            emit PoolCompleted(id);
        } else {
            p.status = PoolStatus.Closed;
            emit GoalClosed(id, p.creator, 0);
        }
    }

    function withdrawRefund(uint256 id) external {
        Pool storage p = _pool(id);
        require(p.mode == Mode.Goal, "not goal");
        require(p.status == PoolStatus.Closed, "refunds not open");
        Member storage m = members[id][msg.sender];
        require(m.joined && !m.refundTaken, "nothing to refund");
        uint256 amount = m.contributedTotal;
        require(amount > 0, "nothing to refund");
        m.refundTaken = true;
        m.contributedTotal = 0;
        p.totalCollected -= amount;
        require(token.transfer(msg.sender, amount), "refund failed");
        emit RefundWithdrawn(id, msg.sender, amount);
    }

    // ------------------------------------------------------------- views

    function _pool(uint256 id) internal view returns (Pool storage) {
        require(id < pools.length, "no pool");
        return pools[id];
    }

    function poolCount() external view returns (uint256) {
        return pools.length;
    }

    function getPool(uint256 id) external view returns (Pool memory) {
        return _pool(id);
    }

    function membersOf(uint256 id) external view returns (address[] memory) {
        _pool(id);
        return memberList[id];
    }

    function memberInfo(uint256 id, address member) external view returns (Member memory) {
        _pool(id);
        return members[id][member];
    }

    function hasContributed(uint256 id, address member) external view returns (bool) {
        Pool storage p = _pool(id);
        return contributed[id][p.currentCycle][member];
    }

    function isDefaulted(uint256 id, address member) external view returns (bool) {
        _pool(id);
        return members[id][member].defaulted;
    }
}
