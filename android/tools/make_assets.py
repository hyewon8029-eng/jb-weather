#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
혜숙이네기상예보 Android 자산 생성기.

1) 런처 아이콘: jb-weather/icons/icon-512.png(둥근 사각) + icon-maskable-512.png 에서
   글리프(해+구름)를 추출해 어댑티브 아이콘 전경(mipmap ic_launcher_foreground)을 만든다.
2) 위젯 아이콘: 24단위 좌표계에서 직접 그려 4×1(24dp) · 4×2(56dp) 해상도별 PNG 로 저장.
3) 위젯 새로고침 아이콘.
4) 위젯 선택 화면용 미리보기 이미지(previewImage).

필요: Pillow, numpy.  실행: python3 android/tools/make_assets.py
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ANDROID = os.path.dirname(HERE)
REPO = os.path.dirname(ANDROID)
WEB_ICONS = os.path.join(REPO, "icons")
RES = os.path.join(ANDROID, "app", "src", "main", "res")

DENSITIES = [("mdpi", 1.0), ("hdpi", 1.5), ("xhdpi", 2.0), ("xxhdpi", 3.0), ("xxxhdpi", 4.0)]
KOREAN_FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"

# 팔레트 (res/values/colors.xml 와 맞춤)
SUN = (251, 191, 36, 255)
MOON = (226, 232, 240, 255)
CLOUD = (226, 232, 240, 255)
CLOUD_SOFT = (248, 250, 252, 255)
CLOUD_STORM = (148, 163, 184, 255)
RAIN = (96, 165, 250, 255)
DRIZZLE = (125, 211, 252, 255)
SNOW = (186, 230, 253, 255)
BOLT = (250, 204, 21, 255)
FOG = (148, 163, 184, 255)
REFRESH = (203, 213, 225, 255)
UNKNOWN = (100, 116, 139, 255)

MASTER = 768  # 24단위 → 32px


def px(v, master=MASTER):
    return v * master / 24.0


def new_mask(master=MASTER):
    return Image.new("L", (master, master), 0)


def paint(dst, mask, color, master=MASTER):
    """L 마스크를 색으로 칠해 RGBA dst 에 합성."""
    layer = Image.new("RGBA", (master, master), (color[0], color[1], color[2], 0))
    a = mask if color[3] == 255 else Image.fromarray((np.asarray(mask, dtype=np.float32) * (color[3] / 255.0)).astype(np.uint8))
    layer.putalpha(a)
    dst.alpha_composite(layer)


def cap_line(draw, p0, p1, width, m=MASTER):
    draw.line([p0, p1], fill=255, width=int(round(width)))
    r = width / 2.0
    for (x, y) in (p0, p1):
        draw.ellipse([x - r, y - r, x + r, y + r], fill=255)


def circle(draw, cx, cy, r, fill=255, m=MASTER):
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill)


def cloud_mask(scale=1.0, center=(12.0, 12.0), dy=0.0, master=MASTER):
    """구름 실루엣(24단위). 기본 배치 중심 (12,12.4)."""
    def T(x, y):
        # 기준 배치 중심 (12, 12.4) 기준으로 scale, center, dy 적용
        x2 = center[0] + (x - 12.0) * scale
        y2 = center[1] + (y - 12.4) * scale + dy
        return px(x2, master), px(y2, master)

    def Td(v):
        return px(v * scale, master)

    m = new_mask(master)
    d = ImageDraw.Draw(m)
    c1x, c1y = T(7.8, 14.4); circle(d, c1x, c1y, Td(3.6))
    c2x, c2y = T(11.6, 11.2); circle(d, c2x, c2y, Td(4.4))
    c3x, c3y = T(16.2, 14.4); circle(d, c3x, c3y, Td(3.6))
    x0, y0 = T(7.8, 12.4)
    x1, y1 = T(16.2, 18.0)
    rr = Td(2.8)
    d.rounded_rectangle([x0, y0, x1, y1], radius=rr, fill=255)
    return m


# ──────────────────────────────────────────────────────────
# 개별 아이콘 마스터 (RGBA 768px)
# ──────────────────────────────────────────────────────────
def icon_sun():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    m = new_mask(); d = ImageDraw.Draw(m)
    circle(d, px(12), px(12), px(4.6))
    for k in range(8):
        ang = math.radians(k * 45)
        p0 = (px(12 + 7.3 * math.cos(ang)), px(12 + 7.3 * math.sin(ang)))
        p1 = (px(12 + 10.2 * math.cos(ang)), px(12 + 10.2 * math.sin(ang)))
        cap_line(d, p0, p1, px(1.8))
    paint(dst, m, SUN)
    return dst


def crescent_mask(cx, cy, r, ox, oy, orr, master=MASTER):
    m = new_mask(master); d = ImageDraw.Draw(m)
    circle(d, px(cx, master), px(cy, master), px(r, master), 255)
    circle(d, px(ox, master), px(oy, master), px(orr, master), 0)
    return m


def icon_moon():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    m = crescent_mask(12.0, 12.2, 8.2, 16.6, 6.6, 7.6)
    paint(dst, m, MOON)
    return dst


def icon_partly(night=False):
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    if not night:
        m = new_mask(); d = ImageDraw.Draw(m)
        cx, cy, r = 8.0, 8.0, 3.0
        circle(d, px(cx), px(cy), px(r))
        for k in range(8):
            ang = math.radians(k * 45)
            p0 = (px(cx + 4.5 * math.cos(ang)), px(cy + 4.5 * math.sin(ang)))
            p1 = (px(cx + 6.3 * math.cos(ang)), px(cy + 6.3 * math.sin(ang)))
            cap_line(d, p0, p1, px(1.6))
        paint(dst, m, SUN)
    else:
        m = crescent_mask(8.4, 8.2, 4.6, 11.0, 5.6, 4.3)
        paint(dst, m, MOON)
    cm = cloud_mask(scale=0.82, center=(13.9, 15.0))
    paint(dst, cm, CLOUD_SOFT)
    return dst


def icon_cloudy():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    paint(dst, cloud_mask(scale=1.0, center=(12.0, 12.0), dy=0.0), CLOUD)
    return dst


def _cloud_shifted(dst, color=CLOUD, scale=0.86, center=(12.0, 13.6)):
    paint(dst, cloud_mask(scale=scale, center=center), color)


def icon_fog():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    _cloud_shifted(dst, CLOUD, 0.86, (12.0, 11.4))
    m = new_mask(); d = ImageDraw.Draw(m)
    for (y, x0, x1) in ((16.6, 4.4, 19.6), (19.3, 6.8, 17.2), (22.0, 9.0, 15.0)):
        cap_line(d, (px(x0), px(y)), (px(x1), px(y)), px(1.8))
    paint(dst, m, FOG)
    return dst


def icon_drizzle():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    _cloud_shifted(dst, CLOUD, 0.86, (12.0, 11.4))
    m = new_mask(); d = ImageDraw.Draw(m)
    for x in (8.4, 12.0, 15.6):
        cap_line(d, (px(x), px(16.8)), (px(x - 0.55), px(19.6)), px(1.7))
    paint(dst, m, DRIZZLE)
    return dst


def icon_rain():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    _cloud_shifted(dst, CLOUD, 0.86, (12.0, 11.4))
    m = new_mask(); d = ImageDraw.Draw(m)
    for x in (8.6, 12.2, 15.8):
        cap_line(d, (px(x), px(16.4)), (px(x - 1.25), px(21.3)), px(1.9))
    paint(dst, m, RAIN)
    return dst


def snowflake(d, cx, cy, r, width):
    for k in range(3):
        ang = math.radians(k * 60)
        dx, dy = r * math.cos(ang), r * math.sin(ang)
        cap_line(d, (px(cx - dx), px(cy - dy)), (px(cx + dx), px(cy + dy)), px(width))


def icon_snow():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    _cloud_shifted(dst, CLOUD, 0.86, (12.0, 11.4))
    m = new_mask(); d = ImageDraw.Draw(m)
    snowflake(d, 8.4, 18.9, 2.0, 1.6)
    snowflake(d, 12.2, 19.8, 2.1, 1.6)
    snowflake(d, 15.9, 18.9, 2.0, 1.6)
    paint(dst, m, SNOW)
    return dst


def icon_sleet():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    _cloud_shifted(dst, CLOUD, 0.86, (12.0, 11.4))
    m = new_mask(); d = ImageDraw.Draw(m)
    cap_line(d, (px(8.0), px(16.6)), (px(6.9), px(21.0)), px(1.9))
    cap_line(d, (px(16.4), px(16.6)), (px(15.3), px(21.0)), px(1.9))
    snowflake(d, 11.9, 19.4, 2.1, 1.6)
    paint(dst, m, DRIZZLE)
    return dst


def icon_thunder():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    _cloud_shifted(dst, CLOUD_STORM, 0.86, (12.0, 11.2))
    m = new_mask(); d = ImageDraw.Draw(m)
    pts = [(13.6, 15.0), (9.4, 20.4), (12.2, 20.4), (10.7, 23.6), (15.6, 18.4), (12.8, 18.4), (14.8, 15.0)]
    d.polygon([(px(x), px(y)) for x, y in pts], fill=255)
    paint(dst, m, BOLT)
    return dst


def icon_unknown():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    m = new_mask(); d = ImageDraw.Draw(m)
    cx = cy = px(12); r = px(7.6); w = px(1.6)
    seg = 9
    for k in range(seg):
        a0 = k * (360.0 / seg) + 6
        a1 = a0 + (360.0 / seg) * 0.58
        pts = []
        steps = 10
        for i in range(steps + 1):
            a = math.radians(a0 + (a1 - a0) * i / steps)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        for i in range(steps):
            d.line([pts[i], pts[i + 1]], fill=255, width=int(round(w)))
        for p in (pts[0], pts[-1]):
            d.ellipse([p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2], fill=255)
    paint(dst, m, UNKNOWN)
    return dst


def icon_refresh():
    dst = Image.new("RGBA", (MASTER, MASTER), (0, 0, 0, 0))
    m = new_mask(); d = ImageDraw.Draw(m)
    r = 6.6
    width = px(1.9)
    cx = cy = px(12)
    # 원호: 40° → 340° (오른쪽 위를 살짝 비운다)
    steps = 120
    pts = []
    for i in range(steps + 1):
        a = math.radians(40 + (340 - 40) * i / steps)
        pts.append((cx + px(r) * math.cos(a), cy + px(r) * math.sin(a)))
    for i in range(steps):
        d.line([pts[i], pts[i + 1]], fill=255, width=int(round(width)))
    for p in (pts[0], pts[-1]):
        d.ellipse([p[0] - width / 2, p[1] - width / 2, p[0] + width / 2, p[1] + width / 2], fill=255)
    # 화살촉: 원호 끝(340°)에서 진행 방향으로
    a = math.radians(340)
    ex, ey = 12 + r * math.cos(a), 12 + r * math.sin(a)
    tx, ty = -math.sin(a), math.cos(a)          # 진행 방향(시계 방향)
    nx, ny = -ty, tx                            # 수직
    tip = (px(ex + tx * 2.6), px(ey + ty * 2.6))
    b1 = (px(ex + nx * 1.8), px(ey + ny * 1.8))
    b2 = (px(ex - nx * 1.8), px(ey - ny * 1.8))
    d.polygon([tip, b1, b2], fill=255)
    paint(dst, m, REFRESH)
    return dst


ICON_BUILDERS = {
    "sun": icon_sun,
    "moon": icon_moon,
    "partly": lambda: icon_partly(False),
    "partly_night": lambda: icon_partly(True),
    "cloudy": icon_cloudy,
    "fog": icon_fog,
    "drizzle": icon_drizzle,
    "rain": icon_rain,
    "snow": icon_snow,
    "sleet": icon_sleet,
    "thunder": icon_thunder,
    "unknown": icon_unknown,
    "refresh": icon_refresh,
}


def save_resized(master_img, path, size):
    img = master_img.resize((size, size), Image.LANCZOS)
    img.save(path, optimize=True)


def build_widget_icons():
    masters = {name: fn() for name, fn in ICON_BUILDERS.items()}
    for dens, scale in DENSITIES:
        d_small = os.path.join(RES, "drawable-" + dens)
        os.makedirs(d_small, exist_ok=True)
        for name, img in masters.items():
            if name == "refresh":
                save_resized(img, os.path.join(d_small, "ic_widget_refresh.png"), int(round(24 * scale)))
                continue
            save_resized(img, os.path.join(d_small, "ic_w_%s.png" % name), int(round(24 * scale)))
            save_resized(img, os.path.join(d_small, "ic_wd_%s.png" % name), int(round(56 * scale)))
    return masters


# ──────────────────────────────────────────────────────────
# 런처 아이콘
# ──────────────────────────────────────────────────────────
def extract_foreground_glyph():
    """icon-maskable-512.png 에서 파란 배경을 빼고 해+구름 글리프만 RGBA 로 추출."""
    im = np.asarray(Image.open(os.path.join(WEB_ICONS, "icon-maskable-512.png")).convert("RGB")).astype(np.float64)
    H, W, _ = im.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)
    X = (xx - W / 2) / (W / 2)
    Y = (yy - H / 2) / (H / 2)
    border = np.zeros((H, W), bool)
    border[:10, :] = True; border[-10:, :] = True; border[:, :10] = True; border[:, -10:] = True
    feats = []
    for i in range(5):
        for j in range(5 - i):
            feats.append((X ** i) * (Y ** j))
    Fb = np.stack(feats, axis=-1)
    bg = np.zeros_like(im)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(Fb[border], im[..., c][border], rcond=None)
        bg[..., c] = Fb @ coef
    # 해(노랑)·구름(흰색) 모두 빨강 채널이 255 → 빨강 채널로 알파를 구한다
    a = np.clip((im[..., 0] - bg[..., 0]) / (255.0 - bg[..., 0]), 0, 1)
    a = np.where(a < 0.06, 0.0, a)
    with np.errstate(divide="ignore", invalid="ignore"):
        F = np.clip(bg + (im - bg) / np.maximum(a[..., None], 1e-3), 0, 255)
    out = np.zeros((H, W, 4), np.float64)
    out[..., :3] = F
    out[..., 3] = a * 255.0
    return Image.fromarray(np.round(out).astype(np.uint8), "RGBA")


def build_launcher_icons():
    base = Image.open(os.path.join(WEB_ICONS, "icon-512.png")).convert("RGBA")
    fg_raw = extract_foreground_glyph()
    # 글리프 무게중심을 512 캔버스 가운데로 (앞서 잰 bbox 중심 276,247.5 → +20, -9 이동)
    fg = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    fg.alpha_composite(fg_raw, (-20, 9))

    # 둥근(squircle) 원형 아이콘용 마스크
    def circle_mask(size, ss=4):
        m = Image.new("L", (size * ss, size * ss), 0)
        d = ImageDraw.Draw(m)
        d.ellipse([0, 0, size * ss - 1, size * ss - 1], fill=255)
        return m.resize((size, size), Image.LANCZOS)

    for dens, scale in DENSITIES:
        folder = os.path.join(RES, "mipmap-" + dens)
        os.makedirs(folder, exist_ok=True)
        legacy_px = int(round(48 * scale))
        save_resized(base.resize((512, 512), Image.LANCZOS), os.path.join(folder, "ic_launcher.png"), legacy_px)
        # round(원형) 레거시 아이콘: 마스크 가능 아이콘 원본에서 원형으로 잘라내기
        maskable = Image.open(os.path.join(WEB_ICONS, "icon-maskable-512.png")).convert("RGBA")
        rnd = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        rnd.paste(maskable, (0, 0), circle_mask(512))
        save_resized(rnd, os.path.join(folder, "ic_launcher_round.png"), legacy_px)
        # 어댑티브 전경(108dp)
        fg_px = int(round(108 * scale))
        save_resized(fg, os.path.join(folder, "ic_launcher_foreground.png"), fg_px)


# ──────────────────────────────────────────────────────────
# 위젯 미리보기 이미지 (위젯 선택 화면용)
# ──────────────────────────────────────────────────────────
def font(size):
    try:
        return ImageFont.truetype(KOREAN_FONT, size)
    except Exception:
        return ImageFont.load_default()


def rounded_card(w, h, radius):
    card = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(card)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=radius, fill=(16, 26, 45, 242), outline=(255, 255, 255, 38), width=2)
    return card


def paste_icon(canvas, master, size, x, y):
    ic = master.resize((size, size), Image.LANCZOS)
    canvas.alpha_composite(ic, (x, y))


def build_previews(masters):
    # ── 4×1 미리보기 (640×184 ≈ 4칸×92dp) ──
    W, H = 640, 200
    img = rounded_card(W, H, 46)
    d = ImageDraw.Draw(img)
    cities = [("군산", "partly", "2°", "구름 조금", None),
              ("전주", "snow", "0°", "눈", "snow"),
              ("익산", "cloudy", "1°", "흐림", None)]
    col_w = 168
    x0 = 30
    for i, (name, ico, temp, word, badge) in enumerate(cities):
        cx = x0 + i * col_w
        d.text((cx, 24), name, font=font(23), fill=(148, 163, 184, 255))
        paste_icon(img, masters[ico], 40, cx - 2, 54)
        d.text((cx + 44, 52), temp, font=font(44), fill=(248, 250, 252, 255))
        d.text((cx, 110), word, font=font(23), fill=(203, 213, 225, 255))
        if badge:
            bw = 34 if badge == "snow" else 34
            bx = cx + 118
            by = 58
            d.rounded_rectangle([bx, by, bx + 36, by + 28], radius=9, fill=(12, 74, 110, 255))
            d.text((bx + 9, by + 2), "눈", font=font(20), fill=(224, 242, 254, 255))
    # 새로고침 버튼
    paste_icon(img, masters["refresh"], 44, 590, 46)
    d.text((30, H - 38), "03:45 갱신", font=font(20), fill=(124, 139, 161, 255))
    out_dir = os.path.join(RES, "drawable-nodpi")
    os.makedirs(out_dir, exist_ok=True)
    img.save(os.path.join(out_dir, "widget_preview_three.png"), optimize=True)

    # ── 4×2 상세 미리보기 (640×360 ≈ 4칸×2칸) ──
    W, H = 640, 360
    img = rounded_card(W, H, 44)
    d = ImageDraw.Draw(img)
    tabs = [("군산", False), ("전주", True), ("익산", False)]
    tx = 30
    for name, on in tabs:
        tw = 76
        if on:
            d.rounded_rectangle([tx, 28, tx + tw, 80], radius=24, fill=(29, 58, 95, 255), outline=(59, 130, 246, 255), width=2)
        d.text((tx + 18, 40), name, font=font(25), fill=(248, 250, 252, 255) if on else (124, 139, 161, 255))
        tx += tw + 8
    paste_icon(img, masters["refresh"], 46, 568, 32)
    d.text((32, 104), "-1°", font=font(86), fill=(248, 250, 252, 255))
    d.text((36, 204), "체감 -4°", font=font(23), fill=(148, 163, 184, 255))
    d.text((36, 242), "약한 눈", font=font(27), fill=(226, 232, 240, 255))
    paste_icon(img, masters["snow"], 112, 494, 104)
    d.text((36, 296), "지금 눈 · 06:15 그침", font=font(25), fill=(125, 211, 252, 255))
    # 하단 줄: 미세먼지 + 갱신 시각 (카드 높이를 조금 넘기므로 카드 안쪽으로 붙임)
    img.save(os.path.join(out_dir, "widget_preview_detail.png"), optimize=True)

    # 4×2 는 하단 줄까지 들어가게 높이 400 으로 다시 그림
    W, H = 640, 400
    img = rounded_card(W, H, 44)
    d = ImageDraw.Draw(img)
    tx = 30
    for name, on in tabs:
        tw = 76
        if on:
            d.rounded_rectangle([tx, 28, tx + tw, 80], radius=24, fill=(29, 58, 95, 255), outline=(59, 130, 246, 255), width=2)
        d.text((tx + 18, 40), name, font=font(25), fill=(248, 250, 252, 255) if on else (124, 139, 161, 255))
        tx += tw + 8
    paste_icon(img, masters["refresh"], 46, 568, 32)
    d.text((32, 100), "-1°", font=font(88), fill=(248, 250, 252, 255))
    d.text((36, 204), "체감 -4°", font=font(23), fill=(148, 163, 184, 255))
    d.text((36, 240), "약한 눈", font=font(27), fill=(226, 232, 240, 255))
    paste_icon(img, masters["snow"], 112, 492, 100)
    d.text((36, 290), "지금 눈 · 06:15 그침", font=font(25), fill=(125, 211, 252, 255))
    d.text((36, 344), "미세먼지 보통 · PM2.5 22㎍/㎥", font=font(21), fill=(74, 222, 128, 255))
    d.text((530, 344), "06:05 갱신", font=font(19), fill=(124, 139, 161, 255))
    img.save(os.path.join(out_dir, "widget_preview_detail.png"), optimize=True)


def main():
    masters = build_widget_icons()
    build_launcher_icons()
    build_previews(masters)
    # 검수용 콘택트 시트 (저장소 밖)
    sheet = Image.new("RGBA", (13 * 120, 120), (15, 23, 42, 255))
    for i, (name, img) in enumerate(masters.items()):
        ic = img.resize((96, 96), Image.LANCZOS)
        sheet.alpha_composite(ic, (i * 120 + 12, 12))
    sheet.convert("RGB").save("/workspace/tmp/jbw-icons/contact_sheet.png")
    print("assets written")


if __name__ == "__main__":
    main()
