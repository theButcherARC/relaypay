// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {OpenDrops} from "../src/OpenDrops.sol";
import {MockUSD8} from "./MockUSD8.sol";

interface Vm {
    function prank(address) external;
    function warp(uint256) external;
    function expectRevert() external;
}

contract OpenDropsTest {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    MockUSD8 token;
    OpenDrops od;
    address creator = address(0xC0FFEE);
    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function setUp() public {
        token = new MockUSD8();
        od = new OpenDrops(address(token));
        token.mint(creator, 1_000_000);
        vm.prank(creator);
        token.approve(address(od), type(uint256).max);
    }

    function _create() internal returns (uint256) {
        vm.prank(creator);
        return od.createOpenDrop(100, 3, block.timestamp + 1 days);
    }

    function testCreateEscrowsTotal() public {
        uint256 id = _create();
        require(id == 0, "id");
        require(token.balanceOf(address(od)) == 300, "escrow");
        require(od.dropCount() == 1, "count");
    }

    function testAnyoneCanClaim() public {
        uint256 id = _create();
        vm.prank(alice);
        od.claim(id);
        require(token.balanceOf(alice) == 100, "paid");
    }

    function testClaimOncePerWallet() public {
        uint256 id = _create();
        vm.prank(alice);
        od.claim(id);
        vm.prank(alice);
        vm.expectRevert();
        od.claim(id);
    }

    function testSoldOut() public {
        uint256 id = _create();
        vm.prank(alice); od.claim(id);
        vm.prank(bob); od.claim(id);
        vm.prank(address(0x1234)); od.claim(id);
        vm.prank(address(0x5678));
        vm.expectRevert();
        od.claim(id);
    }

    function testClaimAfterDeadlineReverts() public {
        uint256 id = _create();
        vm.warp(block.timestamp + 2 days);
        vm.prank(alice);
        vm.expectRevert();
        od.claim(id);
    }

    function testReclaimAfterDeadline() public {
        uint256 id = _create();
        vm.prank(alice); od.claim(id);
        vm.warp(block.timestamp + 2 days);
        uint256 before = token.balanceOf(creator);
        vm.prank(creator);
        od.reclaimUnclaimed(id);
        require(token.balanceOf(creator) == before + 200, "returned");
    }

    function testReclaimTooEarlyReverts() public {
        uint256 id = _create();
        vm.prank(creator);
        vm.expectRevert();
        od.reclaimUnclaimed(id);
    }

    function testReclaimByNonCreatorReverts() public {
        uint256 id = _create();
        vm.warp(block.timestamp + 2 days);
        vm.prank(alice);
        vm.expectRevert();
        od.reclaimUnclaimed(id);
    }

    function testDoubleReclaimReverts() public {
        uint256 id = _create();
        vm.warp(block.timestamp + 2 days);
        vm.prank(creator); od.reclaimUnclaimed(id);
        vm.prank(creator);
        vm.expectRevert();
        od.reclaimUnclaimed(id);
    }

    function testZeroAmountReverts() public {
        vm.prank(creator);
        vm.expectRevert();
        od.createOpenDrop(0, 3, block.timestamp + 1 days);
    }

    function testZeroMaxReverts() public {
        vm.prank(creator);
        vm.expectRevert();
        od.createOpenDrop(100, 0, block.timestamp + 1 days);
    }

    function testPastDeadlineReverts() public {
        vm.prank(creator);
        vm.expectRevert();
        od.createOpenDrop(100, 3, block.timestamp);
    }

    function testUnknownDropReverts() public {
        vm.expectRevert();
        od.claim(99);
    }

    function testGetOpenDrop() public {
        uint256 id = _create();
        (address c, uint256 amt, uint256 maxC, uint256 claimed, , bool closed) = od.getOpenDrop(id);
        require(c == creator && amt == 100 && maxC == 3 && claimed == 0 && !closed, "view");
    }

    function testClaimedCountTracks() public {
        uint256 id = _create();
        vm.prank(alice); od.claim(id);
        (, , , uint256 claimed, , ) = od.getOpenDrop(id);
        require(claimed == 1, "count");
        require(od.hasClaimed(id, alice), "flag");
    }
}
