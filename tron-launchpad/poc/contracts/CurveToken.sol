// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

/// @notice Proof-of-concept: a TRC-20 token that is also its own bonding curve, priced in TRX.
/// Constant product with virtual reserves (pump.fun / SunPump style). NOT AUDITED, NOT FOR MAINNET.
contract CurveToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public constant totalSupply = 1_000_000_000e18;
    uint256 public constant CURVE_SUPPLY = 800_000_000e18; // sold on the curve; rest reserved for the DEX pool

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    // Curve state (TRX amounts in sun, 1 TRX = 1e6 sun)
    uint256 public vTrx;      // virtual TRX reserve
    uint256 public vTok;      // virtual token reserve
    uint256 public sold;      // tokens sold on the curve
    uint256 public realTrx;   // TRX actually held for the curve
    uint256 public feesAccrued;
    uint16 public immutable feeBps; // 100 = 1%
    address public immutable feeTo;
    bool public complete;     // curve filled -> ready to graduate

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event Trade(address indexed trader, bool isBuy, uint256 trxAmount, uint256 tokenAmount, uint256 fee);
    event Complete();

    constructor(string memory n, string memory s, address _feeTo, uint16 _feeBps, uint256 _vTrx, uint256 _vTok) {
        name = n; symbol = s; feeTo = _feeTo; feeBps = _feeBps; vTrx = _vTrx; vTok = _vTok;
        balanceOf[address(this)] = totalSupply;
        emit Transfer(address(0), address(this), totalSupply);
    }

    function buy(uint256 minOut) external payable returns (uint256 out) {
        require(!complete, "complete");
        uint256 fee = msg.value * feeBps / 10_000;
        uint256 inAmt = msg.value - fee;
        out = vTok * inAmt / (vTrx + inAmt);
        require(sold + out <= CURVE_SUPPLY, "exceeds curve"); // POC: no partial fill
        require(out >= minOut, "slippage");
        vTrx += inAmt; vTok -= out; sold += out; realTrx += inAmt; feesAccrued += fee;
        _transfer(address(this), msg.sender, out);
        emit Trade(msg.sender, true, msg.value, out, fee);
        if (sold == CURVE_SUPPLY) { complete = true; emit Complete(); }
    }

    function sell(uint256 amount, uint256 minOut) external returns (uint256 out) {
        require(!complete, "complete");
        uint256 gross = vTrx * amount / (vTok + amount);
        uint256 fee = gross * feeBps / 10_000;
        out = gross - fee;
        require(out >= minOut, "slippage");
        vTok += amount; vTrx -= gross; sold -= amount; realTrx -= gross; feesAccrued += fee;
        _transfer(msg.sender, address(this), amount);
        payable(msg.sender).transfer(out);
        emit Trade(msg.sender, false, out, amount, fee);
    }

    function claimFees() external {
        uint256 f = feesAccrued; feesAccrued = 0;
        payable(feeTo).transfer(f);
    }

    function transfer(address to, uint256 v) external returns (bool) { _transfer(msg.sender, to, v); return true; }
    function approve(address sp, uint256 v) external returns (bool) { allowance[msg.sender][sp] = v; emit Approval(msg.sender, sp, v); return true; }
    function transferFrom(address f, address t, uint256 v) external returns (bool) {
        uint256 a = allowance[f][msg.sender];
        if (a != type(uint256).max) allowance[f][msg.sender] = a - v;
        _transfer(f, t, v); return true;
    }
    function _transfer(address f, address t, uint256 v) internal {
        balanceOf[f] -= v; balanceOf[t] += v; emit Transfer(f, t, v);
    }
}
