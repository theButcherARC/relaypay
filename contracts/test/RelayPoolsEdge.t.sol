// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {RelayPools} from "../src/RelayPools.sol";
import {MockUSD8} from "./MockUSD8.sol";

/// @notice Edge-case suite for RelayPools: creation validation, consent
///         records, committee defaulter accounting end to end, goal
///         refund corners, wrong-mode calls, events, and fuzz checks.
///         Same minimal-cheatcode style as RelayPools.t.sol.
interface VmPoolsEdge {
    function prank(address) external;
    function warp(uint256) external;
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
    function expectEmit(bool, bool, bool, bool, address) external;
}

contract RelayPoolsEdgeTest {
    VmPoolsEdge internal constant vm = VmPoolsEdge(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant CREATOR = address(0x1001);
    address internal constant A = address(0x2001);
    address internal constant B = address(0x2002);
    address internal constant C = address(0x2003);
    address internal constant STRANGER = address(0x3001);

    uint256 internal constant SHARE = 100;
    uint256 internal constant CYCLE = 3600;

    event MemberJoined(uint256 indexed id, address indexed member, uint256 consentAt);
    event CycleSettled(uint256 indexed id, uint256 indexed cycle, address indexed recipient, uint256 pot);
    event DefaulterRecorded(uint256 indexed id, address indexed member);
    event RefundWithdrawn(uint256 indexed id, address indexed member, uint256 amount);

    MockUSD8 internal token;
    RelayPools internal pools;

    function setUp() public {
        token = new MockUSD8();
        pools = new RelayPools(address(token));
        address[3] memory all = [A, B, C];
        for (uint256 i = 0; i < all.length; i++) {
            token.mint(all[i], 10_000);
            vm.prank(all[i]);
            token.approve(address(pools), type(uint256).max);
        }
    }

    function _members() internal pure returns (address[] memory m) {
        m = new address[](3);
        m[0] = A;
        m[1] = B;
        m[2] = C;
    }

    function _committee() internal returns (uint256 id) {
        vm.prank(CREATOR);
        id = pools.createCommitteePool(_members(), SHARE, CYCLE);
    }

    function _goal(uint256 goal, bool flexible, uint256 fixedAmount, bool refundAllowed, uint256 deadline)
        internal
        returns (uint256 id)
    {
        vm.prank(CREATOR);
        id = pools.createGoalPool(_members(), goal, flexible, fixedAmount, refundAllowed, deadline);
    }

    function _joinAll(uint256 id) internal {
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(B);
        pools.joinPool(id);
        vm.prank(C);
        pools.joinPool(id);
    }

    function _pay(address who, uint256 id) internal {
        vm.prank(who);
        pools.contributeCommittee(id);
    }

    // ---------------------------------------------------------- creation validation

    function testConstructorRejectsZeroToken() public {
        vm.expectRevert(bytes("token zero"));
        new RelayPools(address(0));
    }

    function testCommitteeRejectsTwoMembers() public {
        address[] memory m = new address[](2);
        m[0] = A;
        m[1] = B;
        vm.prank(CREATOR);
        vm.expectRevert(bytes("member count"));
        pools.createCommitteePool(m, SHARE, CYCLE);
    }

    function testCommitteeRejectsTwentyOneMembers() public {
        address[] memory m = new address[](21);
        for (uint256 i = 0; i < 21; i++) m[i] = address(uint160(0x5000 + i));
        vm.prank(CREATOR);
        vm.expectRevert(bytes("member count"));
        pools.createCommitteePool(m, SHARE, CYCLE);
    }

    function testCommitteeAcceptsTwentyMembers() public {
        address[] memory m = new address[](20);
        for (uint256 i = 0; i < 20; i++) m[i] = address(uint160(0x5000 + i));
        vm.prank(CREATOR);
        uint256 id = pools.createCommitteePool(m, SHARE, CYCLE);
        require(pools.getPool(id).memberCount == 20, "twenty invited");
        require(pools.membersOf(id).length == 20, "member list stored");
    }

    function testCommitteeRejectsZeroMember() public {
        address[] memory m = new address[](3);
        m[0] = A;
        m[1] = address(0);
        m[2] = C;
        vm.prank(CREATOR);
        vm.expectRevert(bytes("member zero"));
        pools.createCommitteePool(m, SHARE, CYCLE);
    }

    function testCommitteeRejectsZeroAmount() public {
        vm.prank(CREATOR);
        vm.expectRevert(bytes("amount zero"));
        pools.createCommitteePool(_members(), 0, CYCLE);
    }

    function testCommitteeRejectsCycleBelowMinimum() public {
        vm.prank(CREATOR);
        vm.expectRevert(bytes("cycle too short"));
        pools.createCommitteePool(_members(), SHARE, 59);
    }

    function testCommitteeAcceptsMinimumCycle() public {
        vm.prank(CREATOR);
        uint256 id = pools.createCommitteePool(_members(), SHARE, 60);
        require(pools.getPool(id).cycleLength == 60, "minimum cycle stored");
    }

    function testGoalRejectsZeroGoal() public {
        vm.prank(CREATOR);
        vm.expectRevert(bytes("goal zero"));
        pools.createGoalPool(_members(), 0, true, 0, true, block.timestamp + 1 days);
    }

    function testGoalRejectsZeroFixedAmount() public {
        vm.prank(CREATOR);
        vm.expectRevert(bytes("fixed amount zero"));
        pools.createGoalPool(_members(), 300, false, 0, true, block.timestamp + 1 days);
    }

    function testGoalRejectsPastDeadline() public {
        vm.warp(1_000_000);
        vm.prank(CREATOR);
        vm.expectRevert(bytes("deadline past"));
        pools.createGoalPool(_members(), 300, true, 0, true, block.timestamp - 1);
    }

    function testGoalFlexibleIgnoresFixedAmount() public {
        uint256 id = _goal(300, true, 999, true, block.timestamp + 1 days);
        RelayPools.Pool memory p = pools.getPool(id);
        require(p.flexible, "flexible stored");
        require(p.fixedAmount == 0, "fixed amount cleared for flexible pools");
    }

    function testPoolCountAndUnknownPoolReverts() public {
        require(pools.poolCount() == 0, "starts empty");
        _committee();
        _goal(300, true, 0, true, block.timestamp + 1 days);
        require(pools.poolCount() == 2, "two pools");
        vm.expectRevert(bytes("no pool"));
        pools.getPool(2);
    }

    // ---------------------------------------------------------- join and consent

    function testJoinRecordsConsentTimestamp() public {
        vm.warp(500_000);
        uint256 id = _committee();
        vm.prank(A);
        pools.joinPool(id);
        RelayPools.Member memory m = pools.memberInfo(id, A);
        require(m.joined, "joined flag");
        require(m.consentAt == 500_000, "consent time is the join block time");
        require(m.deposit == SHARE, "deposit locked at join");
    }

    function testJoinTwiceReverts() public {
        uint256 id = _committee();
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        vm.expectRevert(bytes("already joined"));
        pools.joinPool(id);
    }

    function testCommitteeNotActiveUntilAllJoined() public {
        uint256 id = _committee();
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(B);
        pools.joinPool(id);
        require(uint8(pools.getPool(id).status) == 0, "still forming with one missing");
        vm.prank(A);
        vm.expectRevert(bytes("not active"));
        pools.contributeCommittee(id);
        vm.prank(C);
        pools.joinPool(id);
        require(uint8(pools.getPool(id).status) == 1, "active once everyone consented");
    }

    function testGoalJoinTakesNoDeposit() public {
        uint256 id = _goal(300, true, 0, true, block.timestamp + 1 days);
        uint256 before = token.balanceOf(A);
        vm.prank(A);
        pools.joinPool(id);
        require(token.balanceOf(A) == before, "goal join moves no funds");
        require(pools.memberInfo(id, A).deposit == 0, "no deposit in goal mode");
    }

    function testJoinEmitsMemberJoined() public {
        vm.warp(700_000);
        uint256 id = _committee();
        vm.expectEmit(true, true, false, true, address(pools));
        emit MemberJoined(id, A, 700_000);
        vm.prank(A);
        pools.joinPool(id);
    }

    // ---------------------------------------------------------- committee play

    function testDoubleContributionSameCycleReverts() public {
        uint256 id = _committee();
        _joinAll(id);
        _pay(A, id);
        vm.prank(A);
        vm.expectRevert(bytes("already paid"));
        pools.contributeCommittee(id);
    }

    function testStrangerCannotContributeCommittee() public {
        uint256 id = _committee();
        _joinAll(id);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not a member"));
        pools.contributeCommittee(id);
    }

    function testHasContributedResetsNextCycle() public {
        uint256 id = _committee();
        _joinAll(id);
        _pay(A, id);
        require(pools.hasContributed(id, A), "counted this cycle");
        _pay(B, id);
        _pay(C, id); // settles cycle 0
        require(!pools.hasContributed(id, A), "fresh cycle, not yet paid");
    }

    function testMarkMissedBeforeDeadlineReverts() public {
        uint256 id = _committee();
        _joinAll(id);
        _pay(A, id);
        _pay(B, id);
        vm.expectRevert(bytes("cycle open"));
        pools.markMissed(id, C);
    }

    function testMarkMissedOnPaidMemberReverts() public {
        uint256 id = _committee();
        _joinAll(id);
        _pay(A, id);
        _pay(B, id);
        vm.warp(block.timestamp + CYCLE + 1);
        vm.expectRevert(bytes("already paid"));
        pools.markMissed(id, A);
    }

    function testMarkMissedByStrangerWorks() public {
        uint256 id = _committee();
        _joinAll(id);
        _pay(A, id);
        _pay(B, id);
        vm.warp(block.timestamp + CYCLE + 1);
        vm.prank(STRANGER);
        pools.markMissed(id, C);
        require(pools.getPool(id).currentCycle == 1, "anyone can settle a miss");
    }

    function testMarkMissedNonMemberReverts() public {
        uint256 id = _committee();
        _joinAll(id);
        vm.warp(block.timestamp + CYCLE + 1);
        vm.expectRevert(bytes("not a member"));
        pools.markMissed(id, STRANGER);
    }

    function testTopUpWhenDepositFullReverts() public {
        uint256 id = _committee();
        _joinAll(id);
        vm.prank(A);
        vm.expectRevert(bytes("deposit full"));
        pools.topUpDeposit(id);
    }

    function testTopUpByNonMemberReverts() public {
        uint256 id = _committee();
        _joinAll(id);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not a member"));
        pools.topUpDeposit(id);
    }

    function testCycleSettledEvent() public {
        uint256 id = _committee();
        _joinAll(id);
        _pay(A, id);
        _pay(B, id);
        vm.expectEmit(true, true, true, true, address(pools));
        emit CycleSettled(id, 0, A, 300);
        _pay(C, id);
    }

    /// @notice Full defaulter accounting: C's deposit covers cycle 0, C is
    ///         removed in cycle 1, C's own pot turn in cycle 2 passes to
    ///         the next active member, clean deposits return at completion,
    ///         and every unit is conserved.
    function testDefaulterFullAccounting() public {
        uint256 id = _committee();
        _joinAll(id);
        // Cycle 0: C misses, deposit covers, pot 300 to A.
        _pay(A, id);
        _pay(B, id);
        vm.warp(block.timestamp + CYCLE + 1);
        pools.markMissed(id, C);
        require(token.balanceOf(A) == 10_100, "A: -100 deposit -100 share +300 pot");
        // Cycle 1: C misses with an empty deposit, removed. Pot is the
        // 200 actually collected, paid to B.
        _pay(A, id);
        _pay(B, id);
        vm.warp(block.timestamp + CYCLE + 1);
        vm.expectEmit(true, true, false, false, address(pools));
        emit DefaulterRecorded(id, C);
        pools.markMissed(id, C);
        require(pools.isDefaulted(id, C), "defaulter on record");
        require(token.balanceOf(B) == 9_900, "B: -100 deposit -200 shares +200 pot");
        // Removed member can no longer contribute.
        vm.prank(C);
        vm.expectRevert(bytes("not a member"));
        pools.contributeCommittee(id);
        // Cycle 2: recipient would be C; pot passes to next active (A).
        _pay(A, id);
        _pay(B, id);
        RelayPools.Pool memory p = pools.getPool(id);
        require(uint8(p.status) == 2, "completed after final cycle");
        require(token.balanceOf(A) == 10_200, "A took the passed pot and deposit back");
        require(token.balanceOf(B) == 9_900, "B deposit back, one share lost to C default");
        require(token.balanceOf(C) == 9_900, "C only lost the deposit");
        require(token.balanceOf(address(pools)) == 0, "contract empty, funds conserved");
    }

    function testContributeAfterCompletionReverts() public {
        uint256 id = _committee();
        _joinAll(id);
        for (uint256 cycle = 0; cycle < 3; cycle++) {
            _pay(A, id);
            _pay(B, id);
            _pay(C, id);
        }
        vm.prank(A);
        vm.expectRevert(bytes("not active"));
        pools.contributeCommittee(id);
    }

    // ---------------------------------------------------------- wrong-mode calls

    function testCommitteeCallsOnGoalPoolRevert() public {
        uint256 id = _goal(300, true, 0, true, block.timestamp + 1 days);
        _joinAll(id);
        vm.prank(A);
        vm.expectRevert(bytes("not committee"));
        pools.contributeCommittee(id);
        vm.expectRevert(bytes("not committee"));
        pools.markMissed(id, A);
        vm.prank(A);
        vm.expectRevert(bytes("not committee"));
        pools.topUpDeposit(id);
    }

    function testGoalCallsOnCommitteePoolRevert() public {
        uint256 id = _committee();
        _joinAll(id);
        vm.prank(A);
        vm.expectRevert(bytes("not goal"));
        pools.contributeGoal(id, 10);
        vm.prank(CREATOR);
        vm.expectRevert(bytes("not goal"));
        pools.closeGoalPool(id);
        vm.prank(A);
        vm.expectRevert(bytes("not goal"));
        pools.withdrawRefund(id);
    }

    // ---------------------------------------------------------- goal play

    function testGoalContributeZeroFlexibleReverts() public {
        uint256 id = _goal(300, true, 0, true, block.timestamp + 1 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        vm.expectRevert(bytes("amount zero"));
        pools.contributeGoal(id, 0);
    }

    function testGoalContributeAfterDeadlineReverts() public {
        uint256 deadline = block.timestamp + 1 days;
        uint256 id = _goal(300, true, 0, true, deadline);
        vm.prank(A);
        pools.joinPool(id);
        vm.warp(deadline + 1);
        vm.prank(A);
        vm.expectRevert(bytes("pool ended"));
        pools.contributeGoal(id, 10);
    }

    function testGoalStrangerCannotContribute() public {
        uint256 id = _goal(300, true, 0, true, block.timestamp + 1 days);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("join first"));
        pools.contributeGoal(id, 10);
    }

    function testGoalExactReachClosesBeforeDeadline() public {
        uint256 id = _goal(300, false, 100, true, block.timestamp + 7 days);
        _joinAll(id);
        vm.prank(A);
        pools.contributeGoal(id, 100);
        vm.prank(B);
        pools.contributeGoal(id, 100);
        vm.prank(C);
        pools.contributeGoal(id, 100);
        uint256 before = token.balanceOf(CREATOR);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        require(token.balanceOf(CREATOR) == before + 300, "exact goal paid out early");
    }

    function testGoalCloseWhileRunningReverts() public {
        uint256 id = _goal(300, true, 0, true, block.timestamp + 7 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 100);
        vm.prank(CREATOR);
        vm.expectRevert(bytes("still running"));
        pools.closeGoalPool(id);
    }

    function testGoalCloseByNonCreatorReverts() public {
        uint256 id = _goal(100, true, 0, true, block.timestamp + 7 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 100);
        vm.prank(A);
        vm.expectRevert(bytes("not creator"));
        pools.closeGoalPool(id);
    }

    function testGoalCloseTwiceReverts() public {
        uint256 id = _goal(100, true, 0, true, block.timestamp + 7 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 100);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        vm.prank(CREATOR);
        vm.expectRevert(bytes("not active"));
        pools.closeGoalPool(id);
    }

    function testGoalOverGoalByOneAfterPartialReverts() public {
        uint256 id = _goal(100, true, 0, true, block.timestamp + 7 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 99);
        vm.prank(A);
        vm.expectRevert(bytes("over goal"));
        pools.contributeGoal(id, 2);
        vm.prank(A);
        pools.contributeGoal(id, 1);
        require(pools.getPool(id).totalCollected == 100, "exact top-up accepted");
    }

    function testRefundBeforeCloseReverts() public {
        uint256 id = _goal(500, true, 0, true, block.timestamp + 1 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 120);
        vm.prank(A);
        vm.expectRevert(bytes("refunds not open"));
        pools.withdrawRefund(id);
    }

    function testRefundDoubleWithdrawReverts() public {
        uint256 id = _goal(500, true, 0, true, block.timestamp + 1 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 120);
        vm.warp(block.timestamp + 2 days);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        vm.prank(A);
        pools.withdrawRefund(id);
        vm.prank(A);
        vm.expectRevert(bytes("nothing to refund"));
        pools.withdrawRefund(id);
    }

    function testRefundForNonContributorReverts() public {
        uint256 id = _goal(500, true, 0, true, block.timestamp + 1 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(B);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 120);
        vm.warp(block.timestamp + 2 days);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        vm.prank(B);
        vm.expectRevert(bytes("nothing to refund"));
        pools.withdrawRefund(id);
    }

    function testRefundsExactPerMemberAndDrainPool() public {
        uint256 id = _goal(1_000, true, 0, true, block.timestamp + 1 days);
        _joinAll(id);
        vm.prank(A);
        pools.contributeGoal(id, 120);
        vm.prank(B);
        pools.contributeGoal(id, 80);
        vm.prank(B);
        pools.contributeGoal(id, 20);
        vm.prank(C);
        pools.contributeGoal(id, 55);
        vm.warp(block.timestamp + 2 days);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        vm.expectEmit(true, true, false, true, address(pools));
        emit RefundWithdrawn(id, B, 100);
        vm.prank(B);
        pools.withdrawRefund(id);
        vm.prank(A);
        pools.withdrawRefund(id);
        vm.prank(C);
        pools.withdrawRefund(id);
        require(token.balanceOf(A) == 10_000, "A whole");
        require(token.balanceOf(B) == 10_000, "B whole across two contributions");
        require(token.balanceOf(C) == 10_000, "C whole");
        require(pools.getPool(id).totalCollected == 0, "pool drained exactly");
        require(token.balanceOf(address(pools)) == 0, "contract empty");
    }

    function testNoRefundPoolRefundsStayClosed() public {
        uint256 id = _goal(500, true, 0, false, block.timestamp + 1 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 120);
        vm.warp(block.timestamp + 2 days);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        vm.prank(A);
        vm.expectRevert(bytes("refunds not open"));
        pools.withdrawRefund(id);
    }

    // ---------------------------------------------------------- fuzz

    function testFuzzCommitteeRotationEveryoneWhole(uint256 share) public {
        share = 1 + (share % 1_000);
        vm.prank(CREATOR);
        uint256 id = pools.createCommitteePool(_members(), share, CYCLE);
        _joinAll(id);
        for (uint256 cycle = 0; cycle < 3; cycle++) {
            _pay(A, id);
            _pay(B, id);
            _pay(C, id);
        }
        require(token.balanceOf(A) == 10_000, "A whole for any share");
        require(token.balanceOf(B) == 10_000, "B whole for any share");
        require(token.balanceOf(C) == 10_000, "C whole for any share");
        require(token.balanceOf(address(pools)) == 0, "contract empty for any share");
    }

    function testFuzzCommitteeManyMembersRotation(uint256 seed) public {
        uint256 count = 3 + (seed % 6); // 3..8 members
        address[] memory m = new address[](count);
        for (uint256 i = 0; i < count; i++) {
            m[i] = address(uint160(0x7000 + i));
            token.mint(m[i], 10_000);
            vm.prank(m[i]);
            token.approve(address(pools), type(uint256).max);
        }
        vm.prank(CREATOR);
        uint256 id = pools.createCommitteePool(m, SHARE, CYCLE);
        for (uint256 i = 0; i < count; i++) {
            vm.prank(m[i]);
            pools.joinPool(id);
        }
        for (uint256 cycle = 0; cycle < count; cycle++) {
            for (uint256 i = 0; i < count; i++) {
                vm.prank(m[i]);
                pools.contributeCommittee(id);
            }
        }
        for (uint256 i = 0; i < count; i++) {
            require(token.balanceOf(m[i]) == 10_000, "every member whole");
            require(pools.memberInfo(id, m[i]).receivedPot, "every member took a pot");
        }
        require(token.balanceOf(address(pools)) == 0, "contract empty");
    }

    function testFuzzGoalRefundExact(uint256 amount) public {
        amount = 1 + (amount % 5_000);
        uint256 id = _goal(10_000, true, 0, true, block.timestamp + 1 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, amount);
        vm.warp(block.timestamp + 2 days);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        vm.prank(A);
        pools.withdrawRefund(id);
        require(token.balanceOf(A) == 10_000, "refund exact for any amount");
        require(token.balanceOf(address(pools)) == 0, "contract empty");
    }

    function testFuzzGoalReachedPaysCreatorExact(uint256 a, uint256 b) public {
        a = 1 + (a % 2_000);
        b = 1 + (b % 2_000);
        uint256 id = _goal(a + b, true, 0, true, block.timestamp + 7 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(B);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, a);
        vm.prank(B);
        pools.contributeGoal(id, b);
        uint256 before = token.balanceOf(CREATOR);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        require(token.balanceOf(CREATOR) == before + a + b, "creator receives exact total");
    }
}
