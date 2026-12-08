#!/usr/bin/env python3
"""씨텍 판정 앱 아이콘 생성 — 스틸 블루그레이 배경 + 컨테이너선 + 파도.

PWA(maskable)·애플 터치·파비콘용 PNG를 icons/에 만든다.
    python3 scripts/make_icons.py
"""
from __future__ import annotations

import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SS = 4                      # 슈퍼샘플 배율(안티에일리어싱)
BASE = 1024                 # 마스터 크기(px)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")

STEEL_TOP = (56, 72, 98)    # #384862
STEEL_BOT = (37, 49, 66)    # #253142
ACCENT = (107, 205, 249)    # #6bcdf9
SEA_BACK = (64, 143, 182)   # #408fb6
SEA_FRONT = (88, 178, 222)  # #58b2de
FOAM = (224, 242, 252)
HULL = (238, 245, 250)      # #eef5fa
DECK = (203, 213, 225)
AMBER = (245, 178, 60)      # #f5b23c


def _lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def background(img: Image.Image) -> None:
    """세로 그라데이션 + 중앙 상단의 은은한 빛무리."""
    w, h = img.size
    top = np.array(STEEL_TOP, dtype=np.float32)
    bot = np.array(STEEL_BOT, dtype=np.float32)
    t = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]
    grad = top[None, None, :] * (1 - t) + bot[None, None, :] * t
    grad = np.repeat(grad, w, axis=1).astype(np.uint8)
    img.paste(Image.fromarray(grad, "RGB"), (0, 0))

    # 빛무리(선박 뒤 은은한 하이라이트)
    glow = Image.new("L", (w, h), 0)
    gd = ImageDraw.Draw(glow)
    cx, cy, r = w * 0.5, h * 0.40, w * 0.46
    gd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=90)
    glow = glow.filter(ImageFilter.GaussianBlur(w * 0.11))
    light = Image.new("RGB", (w, h), (110, 150, 190))
    img.paste(light, (0, 0), glow)


def _wave_mask(size: int, base_y: float, amp: float, freq: float, phase: float) -> Image.Image:
    """y = base_y + amp*sin(...) 위쪽 경계의 파도 영역 마스크."""
    w, h = size, size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    pts = []
    steps = 240
    for i in range(steps + 1):
        x = w * i / steps
        y = base_y * h + amp * h * math.sin(2 * math.pi * freq * (x / w) + phase)
        pts.append((x, y))
    pts += [(w, h), (0, h)]
    d.polygon(pts, fill=255)
    return mask


def _vertical_fill(size: int, y0: float, top: tuple, bottom: tuple) -> Image.Image:
    w, h = size, size
    t = np.clip((np.arange(h, dtype=np.float32) - y0 * h) / max(1.0, (h - y0 * h)), 0, 1)
    t = t[:, None, None]
    top_a = np.array(top, dtype=np.float32)
    bot_a = np.array(bottom, dtype=np.float32)
    arr = top_a[None, None, :] * (1 - t) + bot_a[None, None, :] * t
    arr = np.repeat(arr, w, axis=1).astype(np.uint8)
    return Image.fromarray(arr, "RGB")


def _wave_crest(draw: ImageDraw.ImageDraw, size: int, base_y: float, amp: float,
                freq: float, phase: float, width: float, fill: tuple) -> None:
    pts = []
    steps = 240
    for i in range(steps + 1):
        x = size * i / steps
        y = base_y * size + amp * size * math.sin(2 * math.pi * freq * (x / size) + phase)
        pts.append((x, y))
    draw.line(pts, fill=fill, width=max(1, int(width * size)), joint="curve")


def draw_master() -> Image.Image:
    size = BASE * SS
    img = Image.new("RGB", (size, size))
    background(img)

    # 함선 전체를 살짝 키우고 아래로 내려 물에 닿게 한다
    S, DY = 1.28, -0.008

    def tp(x: float, y: float) -> tuple[float, float]:
        return (((x - 0.5) * S + 0.5) * size, ((y - 0.5) * S + 0.5 + DY) * size)

    def pt(x: float, y: float) -> tuple[float, float]:
        return tp(x, y)

    # --- 뒤쪽 파도(조금 진한 청록) ---
    m1 = _wave_mask(size, base_y=0.696, amp=0.018, freq=0.92, phase=0.9)
    sea1 = _vertical_fill(size, 0.668, SEA_BACK, (26, 74, 99))
    img.paste(sea1, (0, 0), m1)

    d = ImageDraw.Draw(img)

    # --- 선체 ---
    hull = [pt(0.213, 0.548), pt(0.787, 0.548)]
    n = 60
    for i in range(n + 1):
        x = 0.727 + (0.273 - 0.727) * (i / n)
        u = abs(x - 0.5) / 0.25
        y = 0.652 - 0.030 * min(1.0, u) ** 2
        hull.append(pt(x, y))
    hull += [pt(0.213, 0.548)]
    d.polygon(hull, fill=HULL)

    # 선체 옆구리 강조선(옅은 스틸)
    d.line([pt(0.233, 0.578), pt(0.767, 0.578)],
           fill=(150, 174, 196), width=int(0.008 * S * size))

    # --- 갑판 위 컨테이너(앞쪽) ---
    boxes = [(0.252, 0.506, 0.308, 0.548, ACCENT),
             (0.313, 0.506, 0.369, 0.548, DECK),
             (0.252, 0.462, 0.308, 0.504, DECK),
             (0.313, 0.462, 0.369, 0.504, ACCENT)]
    for x0, y0, x1, y1, c in boxes:
        d.rounded_rectangle([pt(x0, y0), pt(x1, y1)],
                            radius=0.006 * S * size, fill=c)

    # --- 선교(캐빈) ---
    d.rounded_rectangle([pt(0.400, 0.410), pt(0.632, 0.550)],
                        radius=0.012 * S * size, fill=HULL)
    for cx in (0.452, 0.516, 0.580):
        d.rounded_rectangle([pt(cx - 0.020, 0.452), pt(cx + 0.020, 0.490)],
                            radius=0.005 * S * size, fill=(44, 58, 79))
    # 연돌(굴뚝) + 앰버 캡
    d.rounded_rectangle([pt(0.548, 0.360), pt(0.596, 0.412)],
                        radius=0.006 * S * size, fill=HULL)
    d.rounded_rectangle([pt(0.548, 0.360), pt(0.596, 0.374)],
                        radius=0.005 * S * size, fill=AMBER)
    # 마스트
    d.line([pt(0.430, 0.414), pt(0.430, 0.352)],
           fill=DECK, width=int(0.009 * S * size))

    # --- 앞쪽 파도 ---
    m2 = _wave_mask(size, base_y=0.740, amp=0.020, freq=0.86, phase=-1.15)
    sea2 = _vertical_fill(size, 0.724, SEA_FRONT, (24, 88, 120))
    img.paste(sea2, (0, 0), m2)

    # 파도 마루의 흰 거품선
    _wave_crest(d, size, 0.740, 0.020, 0.86, -1.15, 0.011, FOAM)
    _wave_crest(d, size, 0.785, 0.013, 1.42, 1.9, 0.007, (170, 220, 245))

    return img


def save(img: Image.Image, name: str, px: int) -> None:
    out = img.resize((px, px), Image.LANCZOS)
    path = os.path.normpath(os.path.join(OUT, name))
    out.save(path, "PNG", optimize=True)
    print(f"{name}: {px}x{px}  {os.path.getsize(path)} bytes")


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    master = draw_master()
    save(master, "icon-192.png", 192)
    save(master, "icon-512.png", 512)
    save(master, "apple-touch-icon.png", 180)
    save(master, "favicon-32.png", 32)


if __name__ == "__main__":
    main()
