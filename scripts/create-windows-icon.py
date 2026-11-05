"""Render the existing public/icon.svg design as multi-size BMP-backed ICO.
Requires Pillow. No AI artwork or external image assets.
"""
from pathlib import Path
from PIL import Image, ImageDraw
root = Path(__file__).resolve().parent.parent
sizes = [16, 24, 32, 48, 64, 128, 256]
# Match the existing 64-unit SVG logo, supersampled for smooth small icons.
im = Image.new('RGBA', (1024, 1024))
d = ImageDraw.Draw(im)
scale = 16
d.rounded_rectangle((0, 0, 1023, 1023), radius=16*scale, fill='#5568cd')
for x,y in [(15,15),(37,15),(15,37),(37,37)]:
    # SVG stroke is centered on the rounded rectangle outline.
    d.rounded_rectangle(((x-1.5)*scale,(y-1.5)*scale,(x+13.5)*scale,(y+13.5)*scale),radius=3.5*scale,fill='white')
    d.rounded_rectangle(((x+1.5)*scale,(y+1.5)*scale,(x+10.5)*scale,(y+10.5)*scale),radius=.5*scale,fill='#5568cd')
import struct
entries=[]; images=[]; offset=6+16*len(sizes)
for size in sizes:
    icon=im.resize((size,size),Image.Resampling.LANCZOS)
    pixels=icon.tobytes('raw','BGRA',0,-1)
    stride=((size+31)//32)*4
    mask=bytearray(stride*size)
    for y in range(size):
        for x in range(size):
            if icon.getpixel((x,size-1-y))[3]==0:
                mask[y*stride+x//8] |= 128>>(x%8)
    data=struct.pack('<IiiHHIIiiII',40,size,size*2,1,32,0,len(pixels),0,0,0,0)+pixels+mask
    entries.append(struct.pack('<BBBBHHII',size%256,size%256,0,0,1,32,len(data),offset))
    images.append(data); offset+=len(data)
(root/'assets/devbench.ico').write_bytes(struct.pack('<HHH',0,1,len(sizes))+b''.join(entries)+b''.join(images))
print('Created assets/devbench.ico: 16, 24, 32, 48, 64, 128, 256 px, 32-bit BMP images.')
