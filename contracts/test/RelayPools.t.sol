// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {RelayPools} from "../src/RelayPools.sol";
import {MockUSD8} from "./MockUSD8.sol";

/// @notice Minimal cheatcode interface, same style as RelayPay.t.sol.
interface Vm {
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function expectRevert() external;
}

contract RelayPoolsTest {
    Vm internal constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant CREATOR = address(0x1001);
    address internal constant A = address(0x2001);
    address internal constant B = address(0x2002);
    address internal constant C = address(0x2003);
    address internal constant STRANGER = address(0x3001);

    uint256 internal constant SHARE = 100; // per-cycle amount
    uint256 internal constant CYCLE = 3600; // 1 hour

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

    function _joinAll(uint256 id) internal {
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(B);
        pools.joinPool(id);
        vm.prank(C);
        pools.joinPool(id);
    }

    function _payAll(uint256 id) internal {
        vm.prank(A);
        pools.contributeCommittee(id);
        vm.prank(B);
        pools.contributeCommittee(id);
        vm.prank(C);
        pools.contributeCommittee(id);
    }

    // ---------------------------------------------------------- committee

    function testCommitteeFullRotation() public {
        uint256 id = _committee();
        _joinAll(id);
        // deposits locked: 3 x 100 sit in the contract
        require(token.balanceOf(address(pools)) == 300, "deposits held");
        RelayPools.Pool memory p = pools.getPool(id);
        require(uint8(p.status) == 1, "active after all joined");

        uint256 aBefore = token.balanceOf(A);
        _payAll(id); // cycle 0 settles to A (first in list)
        require(token.balanceOf(A) == aBefore + 200, "A net: paid 100, pot 300");
        require(pools.memberInfo(id, A).receivedPot, "A received pot");

        _payAll(id); // cycle 1 settles to B
        _payAll(id); // cycle 2 settles to C, pool completes, deposits back
        p = pools.getPool(id);
        require(uint8(p.status) == 2, "completed");
        // Everyone paid 300 in contributions, received one 300 pot, and
        // got the 100 deposit back: final balance = start + 100 deposit back
        // minus 300 paid plus 300 pot = start. Contract must be empty.
        require(token.balanceOf(A) == 10_000, "A whole");
        require(token.balanceOf(B) == 10_000, "B whole");
        require(token.balanceOf(C) == 10_000, "C whole");
        require(token.balanceOf(address(pools)) == 0, "contract empty");
    }

    function testJoinRequiresInvite() public {
        uint256 id = _committee();
        vm.prank(STRANGER);
        vm.expectRevert();
        pools.joinPool(id);
    }

    function testContributeBeforeJoinFails() public {
        uint256 id = _committee();
        vm.prank(A);
        vm.expectRevert();
        pools.contributeCommittee(id);
    }

    function testMissCoveredByDeposit() public {
        uint256 id = _committee();
        _joinAll(id);
        // Cycle 0: A and B pay, C does not. After the deadline anyone can
        // settle C's miss from C's deposit.
        vm.prank(A);
        pools.contributeCommittee(id);
        vm.prank(B);
        pools.contributeCommittee(id);
        vm.warp(block.timestamp + CYCLE + 1);
        pools.markMissed(id, C);
        RelayPools.Pool memory p = pools.getPool(id);
        require(p.currentCycle == 1, "cycle advanced");
        require(pools.memberInfo(id, C).deposit == 0, "deposit used");
        require(!pools.isDefaulted(id, C), "covered miss is not a default");
        require(token.balanceOf(A) == 10_000 - 100 - 100 + 300, "A got full pot");
    }

    function testSecondMissRemovesAndRecordsDefaulter() public {
        uint256 id = _committee();
        _joinAll(id);
        // Cycle 0: C misses, deposit covers.
        vm.prank(A);
        pools.contributeCommittee(id);
        vm.prank(B);
        pools.contributeCommittee(id);
        vm.warp(block.timestamp + CYCLE + 1);
        pools.markMissed(id, C);
        // Cycle 1: C misses again with an empty deposit.
        vm.prank(A);
        pools.contributeCommittee(id);
        vm.prank(B);
        pools.contributeCommittee(id);
        vm.warp(block.timestamp + CYCLE + 1);
        pools.markMissed(id, C);
        require(pools.isDefaulted(id, C), "defaulter recorded");
        require(pools.memberInfo(id, C).removed, "removed");
    }

    function testTopUpDepositAfterCoveredMiss() public {
        uint256 id = _committee();
        _joinAll(id);
        vm.prank(A);
        pools.contributeCommittee(id);
        vm.prank(B);
        pools.contributeCommittee(id);
        vm.warp(block.timestamp + CYCLE + 1);
        pools.markMissed(id, C);
        vm.prank(C);
        pools.topUpDeposit(id);
        require(pools.memberInfo(id, C).deposit == SHARE, "deposit restored");
    }

    function testDuplicateMembersRejected() public {
        address[] memory dup = new address[](3);
        dup[0] = A;
        dup[1] = A;
        dup[2] = C;
        vm.prank(CREATOR);
        vm.expectRevert();
        pools.createCommitteePool(dup, SHARE, CYCLE);
    }

    // ---------------------------------------------------------- goal

    function testGoalReachedCreatorCloses() public {
        address[] memory m = _members();
        vm.prank(CREATOR);
        uint256 id = pools.createGoalPool(m, 250, true, 0, true, block.timestamp + 7 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(B);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 150);
        vm.prank(B);
        pools.contributeGoal(id, 100);
        uint256 before = token.balanceOf(CREATOR);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        require(token.balanceOf(CREATOR) == before + 250, "creator paid");
        require(uint8(pools.getPool(id).status) == 2, "completed");
    }

    function testGoalFixedAmountEnforced() public {
        address[] memory m = _members();
        vm.prank(CREATOR);
        uint256 id = pools.createGoalPool(m, 300, false, 100, true, block.timestamp + 7 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        vm.expectRevert();
        pools.contributeGoal(id, 50);
        vm.prank(A);
        pools.contributeGoal(id, 100);
        require(pools.getPool(id).totalCollected == 100, "fixed counted");
    }

    function testGoalMissedWithRefund() public {
        address[] memory m = _members();
        vm.prank(CREATOR);
        uint256 id = pools.createGoalPool(m, 500, true, 0, true, block.timestamp + 1 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 120);
        vm.warp(block.timestamp + 2 days);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        require(uint8(pools.getPool(id).status) == 3, "closed for refunds");
        uint256 before = token.balanceOf(A);
        vm.prank(A);
        pools.withdrawRefund(id);
        require(token.balanceOf(A) == before + 120, "refund back");
    }

    function testGoalMissedNoRefundCreatorClaims() public {
        address[] memory m = _members();
        vm.prank(CREATOR);
        uint256 id = pools.createGoalPool(m, 500, true, 0, false, block.timestamp + 1 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        pools.contributeGoal(id, 120);
        vm.warp(block.timestamp + 2 days);
        uint256 before = token.balanceOf(CREATOR);
        vm.prank(CREATOR);
        pools.closeGoalPool(id);
        require(token.balanceOf(CREATOR) == before + 120, "creator claims collected");
    }

    function testGoalContributeBeforeJoinFails() public {
        address[] memory m = _members();
        vm.prank(CREATOR);
        uint256 id = pools.createGoalPool(m, 250, true, 0, true, block.timestamp + 7 days);
        vm.prank(A);
        vm.expectRevert();
        pools.contributeGoal(id, 10);
    }

    function testGoalOverGoalRejected() public {
        address[] memory m = _members();
        vm.prank(CREATOR);
        uint256 id = pools.createGoalPool(m, 100, true, 0, true, block.timestamp + 7 days);
        vm.prank(A);
        pools.joinPool(id);
        vm.prank(A);
        vm.expectRevert();
        pools.contributeGoal(id, 101);
    }
}
