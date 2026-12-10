// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {RelayPay} from "../src/RelayPay.sol";
import {MockUSD8} from "./MockUSD8.sol";

/// @notice Edge-case suite for RelayPay: execution-time cap re-checks,
///         boundary values, atomicity, multi-owner isolation, drop
///         lifecycle corners, events, and fuzz conservation checks.
///         Same minimal-cheatcode style as RelayPay.t.sol.
interface VmEdge {
    function prank(address) external;
    function warp(uint256) external;
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
    function expectEmit(bool, bool, bool, bool, address) external;
}

contract RelayPayEdgeTest {
    VmEdge internal constant vm = VmEdge(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    address internal constant OWNER = address(0x1001);
    address internal constant OWNER2 = address(0x1003);
    address internal constant AGENT = address(0x1002);
    address internal constant AGENT2 = address(0x1004);
    address internal constant R1 = address(0x2001);
    address internal constant R2 = address(0x2002);
    address internal constant STRANGER = address(0x3001);

    // Mirror events for expectEmit checks.
    event BatchPaid(address indexed owner, uint256 total, uint256 count);
    event AgentSet(
        address indexed owner, address indexed agent, uint256 perBatchCap, uint256 totalCap, uint256 validUntil
    );
    event BatchScheduleExecuted(uint256 indexed id, uint256 total, uint256 count);
    event DropClaimed(uint256 indexed id, address indexed claimer, uint256 amount);

    MockUSD8 internal token;
    RelayPay internal relay;

    function setUp() public {
        token = new MockUSD8();
        relay = new RelayPay(address(token));
        token.mint(OWNER, 10_000e6);
        token.mint(OWNER2, 10_000e6);
        vm.prank(OWNER);
        token.approve(address(relay), type(uint256).max);
        vm.prank(OWNER2);
        token.approve(address(relay), type(uint256).max);
    }

    function _batch() internal pure returns (address[] memory recipients, uint256[] memory amounts) {
        recipients = new address[](2);
        recipients[0] = R1;
        recipients[1] = R2;
        amounts = new uint256[](2);
        amounts[0] = 100e6;
        amounts[1] = 50e6;
    }

    function _setAgent(uint256 perBatchCap, uint256 totalCap, uint256 validUntil) internal {
        vm.prank(OWNER);
        relay.setAgent(AGENT, perBatchCap, totalCap, validUntil);
    }

    function _schedule(uint256 dueTime) internal returns (uint256 id) {
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.prank(OWNER);
        id = relay.createBatchSchedule(recipients, amounts, dueTime);
    }

    function _drop(uint256 claimDeadline) internal returns (uint256 id) {
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.prank(OWNER);
        id = relay.createDrop(recipients, amounts, claimDeadline);
    }

    function assertEq(uint256 a, uint256 b, string memory what) internal pure {
        require(a == b, string(abi.encodePacked("assertEq failed: ", what)));
    }

    function assertTrue(bool cond, string memory what) internal pure {
        require(cond, string(abi.encodePacked("assertTrue failed: ", what)));
    }

    // --------------------------------------------------------------
    // Constructor and agent permission validation
    // --------------------------------------------------------------

    function testConstructorRejectsZeroToken() public {
        vm.expectRevert(bytes("token is zero address"));
        new RelayPay(address(0));
    }

    function testSetAgentRejectsZeroAgent() public {
        vm.prank(OWNER);
        vm.expectRevert(bytes("agent is zero address"));
        relay.setAgent(address(0), 100e6, 100e6, block.timestamp + 1 days);
    }

    function testSetAgentRejectsZeroPerBatchCap() public {
        vm.prank(OWNER);
        vm.expectRevert(bytes("per-batch cap is zero"));
        relay.setAgent(AGENT, 0, 100e6, block.timestamp + 1 days);
    }

    function testSetAgentRejectsPastExpiry() public {
        vm.warp(1_000_000);
        vm.prank(OWNER);
        vm.expectRevert(bytes("expiry in the past"));
        relay.setAgent(AGENT, 100e6, 100e6, block.timestamp - 1);
    }

    function testSetAgentRejectsExpiryEqualToNow() public {
        vm.warp(1_000_000);
        vm.prank(OWNER);
        vm.expectRevert(bytes("expiry in the past"));
        relay.setAgent(AGENT, 100e6, 100e6, block.timestamp);
    }

    function testRevokeWithoutAgentReverts() public {
        vm.prank(OWNER);
        vm.expectRevert(bytes("no agent set"));
        relay.revokeAgent();
    }

    function testAgentCannotRaiseOwnCaps() public {
        _setAgent(150e6, 150e6, block.timestamp + 7 days);
        // The agent calling setAgent only creates a permission where the
        // agent is the owner; it must not touch the owner's caps.
        vm.prank(AGENT);
        relay.setAgent(AGENT, 1_000_000e6, 1_000_000e6, block.timestamp + 365 days);
        (, uint256 perBatchCap, uint256 totalCap,,) = relay.agentInfo(OWNER);
        assertEq(perBatchCap, 150e6, "owner per-batch cap unchanged");
        assertEq(totalCap, 150e6, "owner total cap unchanged");
    }

    function testReplacingAgentResetsSpent() public {
        _setAgent(150e6, 150e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.warp(due + 1);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id);
        (,, , uint256 spentBefore,) = relay.agentInfo(OWNER);
        assertEq(spentBefore, 150e6, "spent at cap");
        _setAgent(150e6, 150e6, block.timestamp + 7 days);
        (,, , uint256 spentAfter,) = relay.agentInfo(OWNER);
        assertEq(spentAfter, 0, "fresh permission resets spent");
    }

    function testOldAgentBlockedAfterReplacement() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.prank(OWNER);
        relay.setAgent(AGENT2, 200e6, 1_000e6, block.timestamp + 7 days);
        vm.warp(due + 1);
        vm.prank(AGENT);
        vm.expectRevert(bytes("not the agent"));
        relay.executeBatchSchedule(id);
        vm.prank(AGENT2);
        relay.executeBatchSchedule(id);
        assertEq(token.balanceOf(R1), 100e6, "new agent executed");
    }

    // --------------------------------------------------------------
    // batchPay edges
    // --------------------------------------------------------------

    function testBatchPayZeroAddressRecipientReverts() public {
        address[] memory recipients = new address[](2);
        recipients[0] = R1;
        recipients[1] = address(0);
        uint256[] memory amounts = new uint256[](2);
        amounts[0] = 100e6;
        amounts[1] = 50e6;
        vm.prank(OWNER);
        vm.expectRevert(bytes("recipient is zero address"));
        relay.batchPay(recipients, amounts);
        assertEq(token.balanceOf(R1), 0, "nothing paid before the bad entry");
    }

    function testBatchPayExactlyFiftyRecipients() public {
        address[] memory recipients = new address[](50);
        uint256[] memory amounts = new uint256[](50);
        for (uint256 i = 0; i < 50; i++) {
            recipients[i] = address(uint160(0x4000 + i));
            amounts[i] = 1e6;
        }
        vm.prank(OWNER);
        uint256 total = relay.batchPay(recipients, amounts);
        assertEq(total, 50e6, "fifty paid");
        assertEq(token.balanceOf(address(uint160(0x4000 + 49))), 1e6, "last recipient paid");
    }

    function testBatchPayFiftyOneRecipientsReverts() public {
        address[] memory recipients = new address[](51);
        uint256[] memory amounts = new uint256[](51);
        for (uint256 i = 0; i < 51; i++) {
            recipients[i] = address(uint160(0x4000 + i));
            amounts[i] = 1e6;
        }
        vm.prank(OWNER);
        vm.expectRevert(bytes("batch too large"));
        relay.batchPay(recipients, amounts);
    }

    function testBatchPayDuplicateRecipientsPaySum() public {
        address[] memory recipients = new address[](2);
        recipients[0] = R1;
        recipients[1] = R1;
        uint256[] memory amounts = new uint256[](2);
        amounts[0] = 30e6;
        amounts[1] = 70e6;
        vm.prank(OWNER);
        relay.batchPay(recipients, amounts);
        assertEq(token.balanceOf(R1), 100e6, "both entries landed");
    }

    function testBatchPayAtomicOnInsufficientBalance() public {
        address[] memory recipients = new address[](2);
        recipients[0] = R1;
        recipients[1] = R2;
        uint256[] memory amounts = new uint256[](2);
        amounts[0] = 9_999e6;
        amounts[1] = 2e6; // total exceeds the owner's 10_000e6
        vm.prank(OWNER);
        vm.expectRevert();
        relay.batchPay(recipients, amounts);
        assertEq(token.balanceOf(R1), 0, "first leg rolled back");
        assertEq(token.balanceOf(OWNER), 10_000e6, "owner whole");
    }

    function testBatchPayWithoutAllowanceReverts() public {
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.prank(STRANGER);
        vm.expectRevert();
        relay.batchPay(recipients, amounts);
    }

    function testBatchPayEmitsBatchPaid() public {
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.expectEmit(true, false, false, true, address(relay));
        emit BatchPaid(OWNER, 150e6, 2);
        vm.prank(OWNER);
        relay.batchPay(recipients, amounts);
    }

    // --------------------------------------------------------------
    // Schedule creation edges
    // --------------------------------------------------------------

    function testCreateSchedulePastDueReverts() public {
        vm.warp(1_000_000);
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.prank(OWNER);
        vm.expectRevert(bytes("due time in the past"));
        relay.createBatchSchedule(recipients, amounts, block.timestamp - 1);
    }

    function testCreateScheduleDueEqualToNowReverts() public {
        vm.warp(1_000_000);
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.prank(OWNER);
        vm.expectRevert(bytes("due time in the past"));
        relay.createBatchSchedule(recipients, amounts, block.timestamp);
    }

    function testCreateScheduleExactlyAtPerBatchCap() public {
        _setAgent(150e6, 150e6, block.timestamp + 7 days);
        uint256 id = _schedule(block.timestamp + 1 hours);
        assertEq(id, 0, "boundary schedule created");
    }

    function testCreateScheduleOneWeiOverPerBatchCapReverts() public {
        _setAgent(150e6 - 1, 1_000e6, block.timestamp + 7 days);
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.prank(OWNER);
        vm.expectRevert(bytes("over per-batch cap"));
        relay.createBatchSchedule(recipients, amounts, block.timestamp + 1 hours);
    }

    function testCreateScheduleOverTotalCapAfterSpendingReverts() public {
        _setAgent(150e6, 200e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.warp(due + 1);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id); // spent = 150 of 200
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.prank(OWNER);
        vm.expectRevert(bytes("over total cap"));
        relay.createBatchSchedule(recipients, amounts, block.timestamp + 1 hours);
    }

    function testCreateScheduleZeroAddressRecipientReverts() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        address[] memory recipients = new address[](1);
        recipients[0] = address(0);
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = 10e6;
        vm.prank(OWNER);
        vm.expectRevert(bytes("recipient is zero address"));
        relay.createBatchSchedule(recipients, amounts, block.timestamp + 1 hours);
    }

    // --------------------------------------------------------------
    // Execution-time re-checks (the runner is never trusted)
    // --------------------------------------------------------------

    function testExecuteExpiredPermissionReverts() public {
        uint256 validUntil = block.timestamp + 2 hours;
        _setAgent(200e6, 1_000e6, validUntil);
        uint256 id = _schedule(block.timestamp + 1 hours);
        vm.warp(validUntil + 1);
        vm.prank(AGENT);
        vm.expectRevert(bytes("permission expired"));
        relay.executeBatchSchedule(id);
        assertEq(token.balanceOf(R1), 0, "nothing paid after expiry");
    }

    function testExecuteExactlyAtExpiryWorks() public {
        uint256 validUntil = block.timestamp + 2 hours;
        _setAgent(200e6, 1_000e6, validUntil);
        uint256 id = _schedule(block.timestamp + 1 hours);
        vm.warp(validUntil);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id);
        assertEq(token.balanceOf(R1), 100e6, "paid at the expiry boundary");
    }

    function testExecuteExactlyAtDueTimeWorks() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.warp(due);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id);
        assertEq(token.balanceOf(R2), 50e6, "paid at the due boundary");
    }

    function testExecuteRevertsWhenOwnerLoweredPerBatchCap() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due); // total 150 under the old cap
        _setAgent(100e6, 1_000e6, block.timestamp + 7 days); // cap lowered
        vm.warp(due + 1);
        vm.prank(AGENT);
        vm.expectRevert(bytes("over per-batch cap"));
        relay.executeBatchSchedule(id);
    }

    function testThirdExecutionHitsTotalCap() public {
        _setAgent(150e6, 300e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 a = _schedule(due);
        uint256 b = _schedule(due);
        uint256 c = _schedule(due);
        vm.warp(due + 1);
        vm.prank(AGENT);
        relay.executeBatchSchedule(a);
        vm.prank(AGENT);
        relay.executeBatchSchedule(b); // spent exactly 300, at the cap
        vm.prank(AGENT);
        vm.expectRevert(bytes("over total cap"));
        relay.executeBatchSchedule(c);
    }

    function testOwnerCannotExecuteOwnSchedule() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.warp(due + 1);
        vm.prank(OWNER);
        vm.expectRevert(bytes("not the agent"));
        relay.executeBatchSchedule(id);
    }

    function testOtherOwnersAgentCannotExecute() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        vm.prank(OWNER2);
        relay.setAgent(AGENT2, 200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.warp(due + 1);
        vm.prank(AGENT2);
        vm.expectRevert(bytes("not the agent"));
        relay.executeBatchSchedule(id);
    }

    function testExecuteUnknownScheduleReverts() public {
        vm.prank(AGENT);
        vm.expectRevert(bytes("unknown schedule"));
        relay.executeBatchSchedule(999);
    }

    function testScheduleMarkedFailedCannotBeRetried() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.prank(OWNER);
        token.approve(address(relay), 0);
        vm.warp(due + 1);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id); // marked Failed
        vm.prank(OWNER);
        token.approve(address(relay), type(uint256).max);
        vm.prank(AGENT);
        vm.expectRevert(bytes("not pending"));
        relay.executeBatchSchedule(id);
        (,, , uint256 spent,) = relay.agentInfo(OWNER);
        assertEq(spent, 0, "failed execution never counts as spent");
    }

    function testExecuteFailsCleanlyWhenBalanceDrained() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.prank(OWNER);
        token.transfer(STRANGER, 10_000e6); // allowance stays, balance gone
        vm.warp(due + 1);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id);
        (,,, RelayPay.Status status,,) = relay.getSchedule(id);
        assertTrue(status == RelayPay.Status.Failed, "marked failed, not partial");
        assertEq(token.balanceOf(R1), 0, "no partial payment");
    }

    function testExecuteEmitsExecuted() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.warp(due + 1);
        vm.expectEmit(true, false, false, true, address(relay));
        emit BatchScheduleExecuted(id, 150e6, 2);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id);
    }

    function testSpentTrackedPerOwner() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        vm.prank(OWNER2);
        relay.setAgent(AGENT2, 200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.prank(OWNER2);
        uint256 id2 = relay.createBatchSchedule(recipients, amounts, due);
        vm.warp(due + 1);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id);
        (,, , uint256 spent1,) = relay.agentInfo(OWNER);
        (,, , uint256 spent2,) = relay.agentInfo(OWNER2);
        assertEq(spent1, 150e6, "owner1 spent");
        assertEq(spent2, 0, "owner2 untouched");
        assertEq(relay.scheduleIdsOf(OWNER).length, 1, "owner1 list");
        assertEq(relay.scheduleIdsOf(OWNER2)[0], id2, "owner2 list holds its own id");
    }

    // --------------------------------------------------------------
    // Cancel edges
    // --------------------------------------------------------------

    function testCancelByStrangerReverts() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 id = _schedule(block.timestamp + 1 hours);
        vm.prank(STRANGER);
        vm.expectRevert(bytes("not the owner"));
        relay.cancelSchedule(id);
    }

    function testCancelExecutedScheduleReverts() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 id = _schedule(due);
        vm.warp(due + 1);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id);
        vm.prank(OWNER);
        vm.expectRevert(bytes("not pending"));
        relay.cancelSchedule(id);
    }

    function testCancelTwiceReverts() public {
        _setAgent(200e6, 1_000e6, block.timestamp + 7 days);
        uint256 id = _schedule(block.timestamp + 1 hours);
        vm.prank(OWNER);
        relay.cancelSchedule(id);
        vm.prank(OWNER);
        vm.expectRevert(bytes("not pending"));
        relay.cancelSchedule(id);
    }

    function testCancelUnknownScheduleReverts() public {
        vm.prank(OWNER);
        vm.expectRevert(bytes("unknown schedule"));
        relay.cancelSchedule(42);
    }

    function testDueScheduleIdsExcludesCancelledAndExecuted() public {
        _setAgent(500e6, 1_000e6, block.timestamp + 7 days);
        uint256 due = block.timestamp + 1 hours;
        uint256 a = _schedule(due);
        uint256 b = _schedule(due);
        uint256 c = _schedule(due);
        vm.prank(OWNER);
        relay.cancelSchedule(b);
        vm.warp(due + 1);
        vm.prank(AGENT);
        relay.executeBatchSchedule(a);
        uint256[] memory dueIds = relay.dueScheduleIds();
        assertEq(dueIds.length, 1, "only the pending due one remains");
        assertEq(dueIds[0], c, "remaining id is the untouched schedule");
    }

    function testGetScheduleUnknownReverts() public {
        vm.expectRevert(bytes("unknown schedule"));
        relay.getSchedule(7);
    }

    // --------------------------------------------------------------
    // RelayDrops edges
    // --------------------------------------------------------------

    function testCreateDropPastDeadlineReverts() public {
        vm.warp(1_000_000);
        (address[] memory recipients, uint256[] memory amounts) = _batch();
        vm.prank(OWNER);
        vm.expectRevert(bytes("claim deadline in the past"));
        relay.createDrop(recipients, amounts, block.timestamp - 1);
    }

    function testCreateDropZeroAddressRecipientReverts() public {
        address[] memory recipients = new address[](1);
        recipients[0] = address(0);
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = 10e6;
        vm.prank(OWNER);
        vm.expectRevert(bytes("recipient is zero address"));
        relay.createDrop(recipients, amounts, block.timestamp + 1 days);
        assertEq(token.balanceOf(address(relay)), 0, "no escrow taken");
    }

    function testCreateDropFiftyOneRecipientsReverts() public {
        address[] memory recipients = new address[](51);
        uint256[] memory amounts = new uint256[](51);
        for (uint256 i = 0; i < 51; i++) {
            recipients[i] = address(uint160(0x4000 + i));
            amounts[i] = 1e6;
        }
        vm.prank(OWNER);
        vm.expectRevert(bytes("batch too large"));
        relay.createDrop(recipients, amounts, block.timestamp + 1 days);
    }

    function testClaimExactlyAtDeadlineWorks() public {
        uint256 deadline = block.timestamp + 1 hours;
        uint256 id = _drop(deadline);
        vm.warp(deadline);
        vm.prank(R1);
        relay.claim(id);
        assertEq(token.balanceOf(R1), 100e6, "claimed at the boundary");
    }

    function testClaimUnknownDropReverts() public {
        vm.prank(R1);
        vm.expectRevert(bytes("unknown drop"));
        relay.claim(99);
    }

    function testClaimAfterReclaimReverts() public {
        uint256 deadline = block.timestamp + 1 hours;
        uint256 id = _drop(deadline);
        vm.warp(deadline + 1);
        vm.prank(OWNER);
        relay.reclaimUnclaimed(id);
        vm.prank(R1);
        vm.expectRevert(bytes("drop closed"));
        relay.claim(id);
    }

    function testReclaimExactlyAtDeadlineReverts() public {
        uint256 deadline = block.timestamp + 1 hours;
        uint256 id = _drop(deadline);
        vm.warp(deadline);
        vm.prank(OWNER);
        vm.expectRevert(bytes("claim deadline not passed"));
        relay.reclaimUnclaimed(id);
    }

    function testReclaimTwiceReverts() public {
        uint256 deadline = block.timestamp + 1 hours;
        uint256 id = _drop(deadline);
        vm.warp(deadline + 1);
        vm.prank(OWNER);
        relay.reclaimUnclaimed(id);
        vm.prank(OWNER);
        vm.expectRevert(bytes("drop closed"));
        relay.reclaimUnclaimed(id);
    }

    function testReclaimWhenAllClaimedReturnsZero() public {
        uint256 deadline = block.timestamp + 1 hours;
        uint256 id = _drop(deadline);
        vm.prank(R1);
        relay.claim(id);
        vm.prank(R2);
        relay.claim(id);
        vm.warp(deadline + 1);
        vm.prank(OWNER);
        uint256 remaining = relay.reclaimUnclaimed(id);
        assertEq(remaining, 0, "nothing left to reclaim");
        (,,,, bool closed,) = relay.getDrop(id);
        assertTrue(closed, "drop closed even with zero remaining");
    }

    function testGiverCanBeDropRecipient() public {
        address[] memory recipients = new address[](1);
        recipients[0] = OWNER;
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = 25e6;
        vm.prank(OWNER);
        uint256 id = relay.createDrop(recipients, amounts, block.timestamp + 1 days);
        uint256 before = token.balanceOf(OWNER);
        vm.prank(OWNER);
        relay.claim(id);
        assertEq(token.balanceOf(OWNER), before + 25e6, "giver claimed own allocation");
    }

    function testTwoDropsAreIndependent() public {
        uint256 deadline = block.timestamp + 1 hours;
        uint256 first = _drop(deadline);
        uint256 second = _drop(deadline + 1 days);
        assertEq(token.balanceOf(address(relay)), 300e6, "both escrows held");
        vm.prank(R1);
        relay.claim(first);
        assertTrue(!relay.hasClaimed(second, R1), "claim flag is per drop");
        vm.warp(deadline + 1);
        vm.prank(OWNER);
        uint256 remaining = relay.reclaimUnclaimed(first);
        assertEq(remaining, 50e6, "first drop remainder only");
        assertEq(token.balanceOf(address(relay)), 150e6, "second escrow untouched");
        vm.prank(R1);
        relay.claim(second);
        assertEq(token.balanceOf(R1), 200e6, "claimed from both drops");
    }

    function testClaimEmitsDropClaimed() public {
        uint256 id = _drop(block.timestamp + 1 days);
        vm.expectEmit(true, true, false, true, address(relay));
        emit DropClaimed(id, R1, 100e6);
        vm.prank(R1);
        relay.claim(id);
    }

    function testAllocationOfStrangerIsZero() public {
        uint256 id = _drop(block.timestamp + 1 days);
        assertEq(relay.allocationOf(id, STRANGER), 0, "stranger has no allocation");
        assertTrue(!relay.hasClaimed(id, STRANGER), "stranger never claimed");
    }

    function testSetAgentEmitsAgentSet() public {
        uint256 validUntil = block.timestamp + 7 days;
        vm.expectEmit(true, true, false, true, address(relay));
        emit AgentSet(OWNER, AGENT, 200e6, 1_000e6, validUntil);
        vm.prank(OWNER);
        relay.setAgent(AGENT, 200e6, 1_000e6, validUntil);
    }

    // --------------------------------------------------------------
    // Fuzz: conservation and cap enforcement for arbitrary inputs
    // --------------------------------------------------------------

    function testFuzzBatchPayConservesFunds(uint256 amount) public {
        amount = 1 + (amount % 5_000e6);
        address[] memory recipients = new address[](1);
        recipients[0] = R1;
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = amount;
        uint256 ownerBefore = token.balanceOf(OWNER);
        vm.prank(OWNER);
        uint256 total = relay.batchPay(recipients, amounts);
        assertEq(total, amount, "returned total");
        assertEq(token.balanceOf(R1), amount, "recipient received exactly");
        assertEq(token.balanceOf(OWNER), ownerBefore - amount, "owner debited exactly");
    }

    function testFuzzBatchPayManyRecipients(uint256 seed, uint256 amountEach) public {
        uint256 count = 1 + (seed % 50);
        amountEach = 1 + (amountEach % 100e6);
        address[] memory recipients = new address[](count);
        uint256[] memory amounts = new uint256[](count);
        for (uint256 i = 0; i < count; i++) {
            recipients[i] = address(uint160(0x6000 + i));
            amounts[i] = amountEach;
        }
        vm.prank(OWNER);
        uint256 total = relay.batchPay(recipients, amounts);
        assertEq(total, count * amountEach, "total is count times amount");
        assertEq(token.balanceOf(address(uint160(0x6000 + count - 1))), amountEach, "last paid");
    }

    function testFuzzScheduleExecutionSpentEqualsTotal(uint256 a, uint256 b) public {
        a = 1 + (a % 400e6);
        b = 1 + (b % 400e6);
        _setAgent(800e6, 800e6, block.timestamp + 7 days);
        address[] memory recipients = new address[](2);
        recipients[0] = R1;
        recipients[1] = R2;
        uint256[] memory amounts = new uint256[](2);
        amounts[0] = a;
        amounts[1] = b;
        uint256 due = block.timestamp + 1 hours;
        vm.prank(OWNER);
        uint256 id = relay.createBatchSchedule(recipients, amounts, due);
        vm.warp(due + 1);
        vm.prank(AGENT);
        relay.executeBatchSchedule(id);
        (,, , uint256 spent,) = relay.agentInfo(OWNER);
        assertEq(spent, a + b, "spent equals executed total");
        assertEq(token.balanceOf(R1), a, "r1 exact");
        assertEq(token.balanceOf(R2), b, "r2 exact");
    }

    function testFuzzOverPerBatchCapAlwaysReverts(uint256 cap, uint256 extra) public {
        cap = 1 + (cap % 500e6);
        extra = 1 + (extra % 500e6);
        _setAgent(cap, cap + extra, block.timestamp + 7 days);
        address[] memory recipients = new address[](1);
        recipients[0] = R1;
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = cap + extra; // always above the per-batch cap
        vm.prank(OWNER);
        vm.expectRevert(bytes("over per-batch cap"));
        relay.createBatchSchedule(recipients, amounts, block.timestamp + 1 hours);
    }

    function testFuzzDropClaimPlusReclaimConserves(uint256 a, uint256 b) public {
        a = 1 + (a % 1_000e6);
        b = 1 + (b % 1_000e6);
        address[] memory recipients = new address[](2);
        recipients[0] = R1;
        recipients[1] = R2;
        uint256[] memory amounts = new uint256[](2);
        amounts[0] = a;
        amounts[1] = b;
        uint256 deadline = block.timestamp + 1 hours;
        uint256 ownerBefore = token.balanceOf(OWNER);
        vm.prank(OWNER);
        uint256 id = relay.createDrop(recipients, amounts, deadline);
        vm.prank(R1);
        relay.claim(id);
        vm.warp(deadline + 1);
        vm.prank(OWNER);
        uint256 remaining = relay.reclaimUnclaimed(id);
        assertEq(remaining, b, "unclaimed share returned exactly");
        assertEq(token.balanceOf(address(relay)), 0, "escrow fully drained");
        assertEq(token.balanceOf(OWNER), ownerBefore - a, "owner only lost the claimed share");
    }
}
