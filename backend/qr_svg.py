"""
SMS-Attendance — Pure-Python ISO/IEC 18004 QR Code SVG Generator
Zero external dependencies (Python standard library only).
Supports Alphanumeric mode (0010 — fits 18-char signed SMS1 tokens into chunky 21x21 Version 1-M!)
and Byte mode (0100 — UTF-8), Versions 1–6, Error Correction Level M (15% recovery),
optimal 8-mask selection, and crisp scalable SVG output for ultra-fast scanning.
"""

from typing import List, Tuple

_ALNUM_TABLE = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"
_ALNUM_MAP = {ch: idx for idx, ch in enumerate(_ALNUM_TABLE)}

# (version, size, total_data_bytes, num_blocks, ec_per_block, alignment_centers)
_VERSION_SPECS = [
    (1, 21, 16, 1, 10, []),
    (2, 25, 28, 1, 16, [6, 18]),
    (3, 29, 44, 1, 26, [6, 22]),
    (4, 33, 64, 2, 18, [6, 26]),
    (5, 37, 86, 2, 24, [6, 30]),
    (6, 41, 108, 4, 16, [6, 34]),
]

# GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D)
_GF_EXP = [0] * 512
_GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    _GF_EXP[_i] = _x
    _GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    _GF_EXP[_i] = _GF_EXP[_i - 255]


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_generator_poly(degree: int) -> List[int]:
    poly = [1]
    for i in range(degree):
        next_poly = [0] * (len(poly) + 1)
        root = _GF_EXP[i]
        for j, coef in enumerate(poly):
            next_poly[j] ^= coef
            next_poly[j + 1] ^= _gf_mul(coef, root)
        poly = next_poly
    return poly


def _rs_encode(data: List[int], ec_len: int) -> List[int]:
    gen = _rs_generator_poly(ec_len)
    rem = list(data) + [0] * ec_len
    for i in range(len(data)):
        factor = rem[i]
        if factor != 0:
            for j in range(1, len(gen)):
                rem[i + j] ^= _gf_mul(gen[j], factor)
    return rem[len(data):]


def _format_bits(mask: int) -> int:
    # EC level M = 0b00, combined with 3-bit mask
    data = (0b00 << 3) | (mask & 0b111)
    rem = data << 10
    for bit in range(14, 9, -1):
        if rem & (1 << bit):
            rem ^= 0x537 << (bit - 10)
    return ((data << 10) | rem) ^ 0x5412


def _encode_data_codewords(text: str) -> Tuple[int, int, List[int], List[int]]:
    raw_str = text or "SMS-ATT"
    is_alnum = all(ch in _ALNUM_MAP for ch in raw_str)

    bits: List[int] = []
    if is_alnum:
        # Alphanumeric mode (0010): 4-bit mode + 9-bit count (V1-9) + 11 bits/pair + 6 bits/remainder
        # Fits up to 20 chars in Version 1-M (21x21 chunky dots -> +42% larger dot area for instant scan!)
        alnum_str = raw_str[:154]  # Version 6-M alnum limit
        needed_bits = 4 + 9 + (len(alnum_str) // 2) * 11 + (len(alnum_str) % 2) * 6
        needed_bytes = (needed_bits + 7) // 8
        spec = None
        for s in _VERSION_SPECS:
            if s[2] >= needed_bytes:
                spec = s
                break
        if spec is None:
            spec = _VERSION_SPECS[-1]

        version, size, total_data, num_blocks, ec_per_block, align_centers = spec

        for b in (0, 0, 1, 0):
            bits.append(b)
        n = len(alnum_str)
        for shift in range(8, -1, -1):
            bits.append((n >> shift) & 1)
        idx = 0
        while idx + 1 < n:
            val = _ALNUM_MAP[alnum_str[idx]] * 45 + _ALNUM_MAP[alnum_str[idx + 1]]
            for shift in range(10, -1, -1):
                bits.append((val >> shift) & 1)
            idx += 2
        if idx < n:
            val = _ALNUM_MAP[alnum_str[idx]]
            for shift in range(5, -1, -1):
                bits.append((val >> shift) & 1)
    else:
        payload_bytes = raw_str.encode("utf-8")
        # Byte mode overhead: 4-bit mode + 8-bit length + 4-bit terminator = 16 bits = 2 bytes max overhead
        needed = len(payload_bytes) + 2
        spec = None
        for s in _VERSION_SPECS:
            if s[2] >= needed:
                spec = s
                break
        if spec is None:
            payload_bytes = payload_bytes[:106]
            spec = _VERSION_SPECS[-1]

        version, size, total_data, num_blocks, ec_per_block, align_centers = spec

        # Mode indicator: Byte (0100)
        for b in (0, 1, 0, 0):
            bits.append(b)
        # Character count indicator (8 bits for Versions 1–9)
        n = len(payload_bytes)
        for shift in range(7, -1, -1):
            bits.append((n >> shift) & 1)
        # Payload bits
        for byte in payload_bytes:
            for shift in range(7, -1, -1):
                bits.append((byte >> shift) & 1)

    max_bits = total_data * 8
    # Terminator (up to 4 zero bits)
    for _ in range(min(4, max_bits - len(bits))):
        bits.append(0)
    # Pad to byte boundary
    while len(bits) % 8 != 0:
        bits.append(0)

    data_cw: List[int] = []
    for i in range(0, len(bits), 8):
        val = 0
        for b in bits[i:i + 8]:
            val = (val << 1) | b
        data_cw.append(val)

    # Pad codewords 0xEC, 0x11 alternating
    pad_idx = 0
    while len(data_cw) < total_data:
        data_cw.append(0xEC if pad_idx % 2 == 0 else 0x11)
        pad_idx += 1

    # Split into blocks and compute Reed-Solomon EC codewords
    block_size = total_data // num_blocks
    data_blocks = [data_cw[i * block_size:(i + 1) * block_size] for i in range(num_blocks)]
    ec_blocks = [_rs_encode(blk, ec_per_block) for blk in data_blocks]

    # Interleave data codewords, then EC codewords
    codewords: List[int] = []
    for col in range(block_size):
        for blk in data_blocks:
            codewords.append(blk[col])
    for col in range(ec_per_block):
        for blk in ec_blocks:
            codewords.append(blk[col])

    return version, size, align_centers, codewords


def _mask_condition(mask: int, r: int, c: int) -> bool:
    if mask == 0:
        return (r + c) % 2 == 0
    if mask == 1:
        return r % 2 == 0
    if mask == 2:
        return c % 3 == 0
    if mask == 3:
        return (r + c) % 3 == 0
    if mask == 4:
        return ((r // 2) + (c // 3)) % 2 == 0
    if mask == 5:
        return ((r * c) % 2) + ((r * c) % 3) == 0
    if mask == 6:
        return (((r * c) % 2) + ((r * c) % 3)) % 2 == 0
    return (((r + c) % 2) + ((r * c) % 3)) % 2 == 0


def _build_base_matrix(size: int, align_centers: List[int]) -> Tuple[List[List[int]], List[List[bool]]]:
    grid = [[0] * size for _ in range(size)]
    func = [[False] * size for _ in range(size)]

    def set_func(r: int, c: int, val: int) -> None:
        if 0 <= r < size and 0 <= c < size:
            grid[r][c] = val
            func[r][c] = True

    def place_finder(top: int, left: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = top + dr, left + dc
                if 0 <= r < size and 0 <= c < size:
                    in_outer = 0 <= dr <= 6 and 0 <= dc <= 6
                    on_border = dr in (0, 6) or dc in (0, 6)
                    in_center = 2 <= dr <= 4 and 2 <= dc <= 4
                    val = 1 if (in_outer and (on_border or in_center)) else 0
                    set_func(r, c, val)

    # 3 Finder patterns + separators
    place_finder(0, 0)
    place_finder(0, size - 7)
    place_finder(size - 7, 0)

    # Alignment patterns
    for r0 in align_centers:
        for c0 in align_centers:
            if func[r0][c0]:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    val = 1 if (max(abs(dr), abs(dc)) != 1) else 0
                    set_func(r0 + dr, c0 + dc, val)

    # Timing patterns
    for i in range(8, size - 8):
        if not func[6][i]:
            set_func(6, i, 1 if i % 2 == 0 else 0)
        if not func[i][6]:
            set_func(i, 6, 1 if i % 2 == 0 else 0)

    # Reserve format info areas (filled after masking)
    for i in range(9):
        if not func[8][i]:
            set_func(8, i, 0)
        if not func[i][8]:
            set_func(i, 8, 0)
    for i in range(size - 8, size):
        if not func[8][i]:
            set_func(8, i, 0)
        if not func[i][8]:
            set_func(i, 8, 0)

    # Dark module
    set_func(size - 8, 8, 1)

    return grid, func


def _apply_format_bits(grid: List[List[int]], size: int, mask: int) -> None:
    fmt = _format_bits(mask)
    bits = [(fmt >> (14 - i)) & 1 for i in range(15)]

    # Copy 1: top-left
    tl_row8 = [0, 1, 2, 3, 4, 5, 7, 8]
    for idx, c in enumerate(tl_row8):
        grid[8][c] = bits[idx]
    tl_col8 = [7, 5, 4, 3, 2, 1, 0]
    for idx, r in enumerate(tl_col8):
        grid[r][8] = bits[8 + idx]

    # Copy 2: bottom-left & top-right
    for idx in range(7):
        grid[size - 1 - idx][8] = bits[idx]
    for idx in range(8):
        grid[8][size - 8 + idx] = bits[7 + idx]


def _penalty_score(grid: List[List[int]], size: int) -> int:
    penalty = 0
    # Rule 1: runs of 5+ same color in rows and columns
    for r in range(size):
        run_color = grid[r][0]
        run_len = 1
        for c in range(1, size):
            if grid[r][c] == run_color:
                run_len += 1
            else:
                if run_len >= 5:
                    penalty += 3 + (run_len - 5)
                run_color = grid[r][c]
                run_len = 1
        if run_len >= 5:
            penalty += 3 + (run_len - 5)

    for c in range(size):
        run_color = grid[0][c]
        run_len = 1
        for r in range(1, size):
            if grid[r][c] == run_color:
                run_len += 1
            else:
                if run_len >= 5:
                    penalty += 3 + (run_len - 5)
                run_color = grid[r][c]
                run_len = 1
        if run_len >= 5:
            penalty += 3 + (run_len - 5)

    # Rule 2: 2x2 blocks of same color
    for r in range(size - 1):
        for c in range(size - 1):
            v = grid[r][c]
            if v == grid[r][c + 1] == grid[r + 1][c] == grid[r + 1][c + 1]:
                penalty += 3

    # Rule 4: balance of dark modules
    dark = sum(sum(row) for row in grid)
    total = size * size
    pct = (dark * 100) / total
    penalty += int(abs(pct - 50) // 5) * 10
    return penalty


def generate_qr_matrix(text: str) -> List[List[int]]:
    _, size, align_centers, codewords = _encode_data_codewords(text or "SMS-ATT")
    base_grid, func = _build_base_matrix(size, align_centers)

    # Bitstream of codewords
    bitstream: List[int] = []
    for cw in codewords:
        for shift in range(7, -1, -1):
            bitstream.append((cw >> shift) & 1)

    # Place data bits in upward/downward 2-column zigzag
    bit_idx = 0
    col = size - 1
    upward = True
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if upward else range(size)
        for r in rows:
            for dc in (0, -1):
                c = col + dc
                if not func[r][c]:
                    val = bitstream[bit_idx] if bit_idx < len(bitstream) else 0
                    base_grid[r][c] = val
                    bit_idx += 1
        upward = not upward
        col -= 2

    # Choose optimal mask (0..7)
    best_grid = None
    best_score = 10**9
    for mask in range(8):
        candidate = [row[:] for row in base_grid]
        for r in range(size):
            for c in range(size):
                if not func[r][c] and _mask_condition(mask, r, c):
                    candidate[r][c] ^= 1
        _apply_format_bits(candidate, size, mask)
        score = _penalty_score(candidate, size)
        if score < best_score:
            best_score = score
            best_grid = candidate

    return best_grid  # type: ignore


def generate_qr_svg(text: str, quiet_zone: int = 4, fg: str = "#000000", bg: str = "#ffffff") -> str:
    matrix = generate_qr_matrix(text)
    size = len(matrix)
    vb = size + quiet_zone * 2
    rects: List[str] = []
    for r in range(size):
        c = 0
        while c < size:
            if matrix[r][c] == 1:
                start = c
                while c < size and matrix[r][c] == 1:
                    c += 1
                rects.append(
                    f'<rect x="{start + quiet_zone}" y="{r + quiet_zone}" width="{c - start}" height="1"/>'
                )
            else:
                c += 1

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb} {vb}" '
        f'shape-rendering="crispEdges" role="img" aria-label="QR Code">'
        f'<rect width="{vb}" height="{vb}" fill="{bg}"/>'
        f'<g fill="{fg}">{"".join(rects)}</g>'
        f'</svg>'
    )
