"""Minimal pixel canvas: RGBA grid, shapes, outlines, nearest-neighbour PNG export."""
import struct, zlib, math


def rgb(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def shade(c, f):
    return (max(0, min(255, int(c[0] * f))), max(0, min(255, int(c[1] * f))), max(0, min(255, int(c[2] * f))), c[3])


def mix(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(4))


class Pix:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.p = [[None] * w for _ in range(h)]
        self.oy = 0

    def get(self, x, y):
        y = int(y) + self.oy
        if 0 <= x < self.w and 0 <= y < self.h:
            return self.p[y][x]
        return None

    def set(self, x, y, c):
        x, y = int(x), int(y) + self.oy
        if 0 <= x < self.w and 0 <= y < self.h and c is not None:
            if len(c) == 4 and c[3] < 255 and self.p[y][x]:
                c = mix(self.p[y][x], (c[0], c[1], c[2], 255), c[3] / 255)
            self.p[y][x] = c

    def rect(self, x, y, w, h, c):
        for yy in range(int(y), int(y + h)):
            for xx in range(int(x), int(x + w)):
                self.set(xx, yy, c)

    def ellipse(self, cx, cy, rx, ry, c, top_only=False):
        for yy in range(int(cy - ry - 1), int(cy + ry + 2)):
            for xx in range(int(cx - rx - 1), int(cx + rx + 2)):
                dx, dy = (xx + 0.5 - cx) / rx, (yy + 0.5 - cy) / ry
                if dx * dx + dy * dy <= 1.0:
                    self.set(xx, yy, c)

    def line(self, x0, y0, x1, y1, c):
        n = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
        for i in range(n + 1):
            t = i / max(1, n)
            self.set(round(x0 + (x1 - x0) * t), round(y0 + (y1 - y0) * t), c)

    def blit(self, other, ox, oy, flip=False):
        for y in range(other.h):
            for x in range(other.w):
                c = other.p[y][other.w - 1 - x if flip else x]
                if c is not None:
                    self.set(ox + x, oy + y, c)

    def outline(self, col=None, darken=0.35):
        """Selective outline: transparent pixels next to filled ones become a dark tone of the neighbour."""
        saved, self.oy = self.oy, 0
        add = []
        for y in range(self.h):
            for x in range(self.w):
                if self.p[y][x] is not None:
                    continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    n = self.get(x + dx, y + dy)
                    if n is not None and n[3] == 255:
                        add.append((x, y, col or shade(n, darken)))
                        break
        for x, y, c in add:
            self.p[y][x] = c
        self.oy = saved

    def flipped(self):
        o = Pix(self.w, self.h)
        for y in range(self.h):
            o.p[y] = list(reversed(self.p[y]))
        return o

    def png(self, path, scale=4):
        W, H = self.w * scale, self.h * scale
        raw = bytearray()
        for y in range(self.h):
            row = bytearray()
            for x in range(self.w):
                c = self.p[y][x] or (0, 0, 0, 0)
                row += bytes(c) * scale
            for _ in range(scale):
                raw += b"\x00" + row
        def chunk(t, d):
            return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
        open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 6, 0, 0, 0))
                               + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b""))
