# RelayPools full run, Aevum Testnet (chain 44005)

A complete live run of both pool types on the deployed RelayPools
contract, every step a real transaction on Aevum Testnet.

- RelayPools contract: `0x01cF8C908eBC6b908E22bCb941eC008BE6D85B7e`
  (verified on the explorer)
- Token: tUSD8 `0x456569838f1d43009A91ebA4263147Afd7233483` (6 decimals)
- Members (3 test wallets):
  - A (owner): `0xa04C24A33Dd54cE8142319FEccDd9602C5D1AAaE`
  - B (pool creator): `0xc8233b063b90AF45Ad0a6599206c0e9aef4958FB`
  - C (member): `0x7e8b14e968AbE7a821bd93339952D582Ea87D87a`
- Amounts: 0.01 tUSD8 per member per step, goal 0.03 tUSD8.

## Setup

- Fund member C with tUSD8:
  https://explorer-test.qday.info/tx/0x295f0f3e4aea69324b7b482e381da987bf25cf424864a02514ce4a310d218d73
- Fund member C with tQDAY gas:
  https://explorer-test.qday.info/tx/0x0673a224eab92e49e5ba242d8581d3ce66335fd5f1f6b338fa7bdde8018e82d3

## Committee pool (pool 0)

Rules: 3 members, 0.01 tUSD8 per cycle, 60 second cycles. Joining locks
a deposit of one cycle. Cycle 0 pot goes to the first member (B).

- Create pool:
  https://explorer-test.qday.info/tx/0x67811b8bc81fe906add4404aec89917340bcffd5158c9f61d75c544b735a0e77
- B approve:
  https://explorer-test.qday.info/tx/0xe9fc80305456149c5946ba1f47344cfb640ad62c0f217ff0e0f411dd907099d3
- B join (consent + deposit locked):
  https://explorer-test.qday.info/tx/0x6472da2acae9754a1b5017814a90d2cb76dedf337137f4f78400058a86c94c33
- C approve:
  https://explorer-test.qday.info/tx/0x433908d35bdad2704744b6695b2e844d06346039b5c814cb2acf2e5d5f8b5911
- C join (consent + deposit locked):
  https://explorer-test.qday.info/tx/0x4f1f6e3162dfc8d8720d558b1c2c9a8f6d2358bdb8bd1c48cb500d3cf7977afb
- A approve:
  https://explorer-test.qday.info/tx/0x3cc0aa814226f8c5d7b73f9de7b6d80346d3d452c3a59ed2279906e16dab1126
- A join (consent + deposit locked):
  https://explorer-test.qday.info/tx/0xf91f543c7a91cd72b5e0a009df7f4cfdda8fff9325072e68bce079991f841901
- A approve for cycle contribution:
  https://explorer-test.qday.info/tx/0xff45262e145e3b2df47508fbd7a8960e0243808d96a43d9f8edcb85c941bc769
- A contribute cycle 0:
  https://explorer-test.qday.info/tx/0x61676eb3fc71f4c5b4cb3b8c36fdb1ef1e53e4a7347d1be6338c63dba3c7931a
- B approve for cycle contribution:
  https://explorer-test.qday.info/tx/0x5eedf3ae7b8bd62669fec7052fc3adbc15dd603881f6221be3bbc89565966cb7
- B contribute cycle 0:
  https://explorer-test.qday.info/tx/0xeaf3c98a3cee738f76eb417938e1a92a7271b44dd987dfbc4bd012255af255f7
- C approve for cycle contribution:
  https://explorer-test.qday.info/tx/0xac1dba9e3a28300fec6671045def26af016679d7822b38654bde8e2d9c138324
- C contribute cycle 0 (third contribution, settles the cycle):
  https://explorer-test.qday.info/tx/0x0edb0e86b20eebc218299629fb30d10275f5bb1f9a5874c4424d27ee79cc7ff6
- Cycle 0 settlement: the 0.03 tUSD8 pot was paid to B inside the third
  contribution transaction above. Verified by balance: B held 0.035
  tUSD8 after paying its own 0.01 contribution and 0.065 tUSD8 after
  the settlement. The pool advanced to cycle 1.

## Goal pool (pool 1)

Rules: fixed contributions of 0.01 tUSD8, goal 0.03 tUSD8, refunds
allowed if the deadline passes first. Joining is the signed consent.

- Create pool:
  https://explorer-test.qday.info/tx/0x29a092ade66b07ebc4d0cb780a12a0e783b2a0e85114cdd44f4dd239d431a3cf
- B join (consent):
  https://explorer-test.qday.info/tx/0xe996ddba8fcfa8845b086e0c051c06680affd3b4d93a878b8b274a1589e0e557
- B contribute 0.01:
  https://explorer-test.qday.info/tx/0x567ac694b0dba4276f578ac26495aec2c63b5b74e832102526fe05a7542e1cb1
- C join (consent):
  https://explorer-test.qday.info/tx/0xad3f87c6d74b1acdc846c4ffb3281cfc977e37f7c2efb0d2be20f8631765c2d7
- C contribute 0.01:
  https://explorer-test.qday.info/tx/0xcc50bf25d0cac1778848831adaf53d82a1ad13ca5b4c39ae4640e9f783253515
- A join (consent):
  https://explorer-test.qday.info/tx/0xa462c0236344ce866bbfa0e9a3454c7fce2893f0ab7ae9e181ab9dfcdcba5c41

## Goal pool outcome: deadline missed, refunds paid

The pool deadline (creation + 24 hours) passed on Dec 6, 2026 before
member A joined, so no further contribution was possible and the goal
closed at 0.02 of 0.03 tUSD8. The run therefore exercised the missed
goal path with refunds allowed, end to end:

- Creator closes the pool after the deadline:
  https://explorer-test.qday.info/tx/0x19096ed20409fe0e872dacc63d9855ae769c825061a994724452f3b6c6d43b78
- B withdraws its 0.01 refund:
  https://explorer-test.qday.info/tx/0x5c9752791c8475f4e6c455eb6b79cdd8a27b88e1990c3baae57db39bc475ba50
- C withdraws its 0.01 refund:
  https://explorer-test.qday.info/tx/0x16336cb750b4dfbc2493ab06fa190885d31953f10830f85cdfb9f04b3ca5f6b8

Every contributed cent was returned by the contract. A
goal-reached run (fresh pool, longer deadline) can be added before
submission if wanted.
