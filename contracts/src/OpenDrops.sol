// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IERC20 {
    function transferFrom(address from, address to, uint256 value) external returns (bool);
    function transfer(address to, uint256 value) external returns (bool);
}

/// @notice Open first-come-first-serve drops. Creator escrows a fixed
/// amount per claim for a fixed number of spots. Anyone can claim once
/// per wallet until spots run out or the deadline passes. Unclaimed
/// funds return to the creator after the deadline.
contract OpenDrops {
    IERC20 public immutable token;

    struct OpenDrop {
        address creator;
        uint256 amountPerClaim;
        uint256 maxClaimants;
        uint256 claimedCount;
        uint256 claimDeadline;
        bool closed;
    }

    OpenDrop[] public drops;
    mapping(uint256 => mapping(address => bool)) public hasClaimed;

    event OpenDropCreated(uint256 indexed id, address indexed creator, uint256 amountPerClaim, uint256 maxClaimants, uint256 claimDeadline);
    event OpenDropClaimed(uint256 indexed id, address indexed claimer, uint256 amount);
    event OpenDropReclaimed(uint256 indexed id, address indexed creator, uint256 amount);

    constructor(address token_) {
        require(token_ != address(0), "zero token");
        token = IERC20(token_);
    }

    function createOpenDrop(uint256 amountPerClaim, uint256 maxClaimants, uint256 claimDeadline) external returns (uint256 id) {
        require(amountPerClaim > 0, "zero amount");
        require(maxClaimants > 0 && maxClaimants <= 10000, "bad max");
        require(claimDeadline > block.timestamp, "deadline passed");
        uint256 total = amountPerClaim * maxClaimants;
        require(token.transferFrom(msg.sender, address(this), total), "transfer failed");
        id = drops.length;
        drops.push(OpenDrop(msg.sender, amountPerClaim, maxClaimants, 0, claimDeadline, false));
        emit OpenDropCreated(id, msg.sender, amountPerClaim, maxClaimants, claimDeadline);
    }

    function claim(uint256 id) external {
        require(id < drops.length, "unknown drop");
        OpenDrop storage d = drops[id];
        require(!d.closed, "closed");
        require(block.timestamp <= d.claimDeadline, "deadline passed");
        require(d.claimedCount < d.maxClaimants, "sold out");
        require(!hasClaimed[id][msg.sender], "already claimed");
        hasClaimed[id][msg.sender] = true;
        d.claimedCount += 1;
        require(token.transfer(msg.sender, d.amountPerClaim), "transfer failed");
        emit OpenDropClaimed(id, msg.sender, d.amountPerClaim);
    }

    function reclaimUnclaimed(uint256 id) external {
        require(id < drops.length, "unknown drop");
        OpenDrop storage d = drops[id];
        require(msg.sender == d.creator, "not creator");
        require(!d.closed, "closed");
        require(block.timestamp > d.claimDeadline, "too early");
        d.closed = true;
        uint256 remaining = (d.maxClaimants - d.claimedCount) * d.amountPerClaim;
        if (remaining > 0) require(token.transfer(d.creator, remaining), "transfer failed");
        emit OpenDropReclaimed(id, d.creator, remaining);
    }

    function getOpenDrop(uint256 id) external view returns (address creator, uint256 amountPerClaim, uint256 maxClaimants, uint256 claimedCount, uint256 claimDeadline, bool closed) {
        require(id < drops.length, "unknown drop");
        OpenDrop storage d = drops[id];
        return (d.creator, d.amountPerClaim, d.maxClaimants, d.claimedCount, d.claimDeadline, d.closed);
    }

    function dropCount() external view returns (uint256) {
        return drops.length;
    }
}
