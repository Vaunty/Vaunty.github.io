"""Encode the transparent renders and build a proof sheet on the actual card colour."""
import sys
import os
import time
from io import BytesIO
from tempfile import NamedTemporaryFile
from pathlib import Path
from PIL import Image, ImageDraw

source, target, qa = (Path(p) for p in sys.argv[1:4])
proof = '--proof' in sys.argv
tabs = ['timeline','projects','research','security','experience','activity','research_resume','industry']
worlds = sorted(p for p in source.iterdir() if p.is_dir())

def write_webp(image, path):
    buffer = BytesIO()
    image.save(buffer, 'WEBP', lossless=True, method=5)
    data = buffer.getvalue()
    if path.exists() and path.read_bytes() == data:
        return
    with NamedTemporaryFile(dir=path.parent, suffix='.tmp', delete=False) as output:
        output.write(data)
        new_path = Path(output.name)
    try:
        for attempt in range(8):
            try:
                os.replace(new_path, path)
                break
            except PermissionError:
                if attempt == 7:
                    raise
                time.sleep(.1 * (attempt+1))
    finally:
        new_path.unlink(missing_ok=True)

sheet = Image.new('RGB', (8*160,len(worlds)*194), '#17201f')
draw = ImageDraw.Draw(sheet)
for row, world in enumerate(worlds):
    (target/world.name).mkdir(parents=True,exist_ok=True)
    for col, tab in enumerate(tabs):
        im = Image.open(world/(tab+'.png')).convert('RGBA')
        bounds = im.getchannel('A').point(lambda a: 255 if a>32 else 0).getbbox()
        if not bounds or min(bounds[0],bounds[1],im.width-bounds[2],im.height-bounds[3]) < 3:
            raise ValueError(f'{world.name}/{tab} touches the frame: {bounds}')
        if not proof:
            write_webp(im,target/world.name/(tab+'@3x.webp'))
        write_webp(im.resize((256,256),Image.Resampling.LANCZOS),target/world.name/(tab+'.webp'))
        thumb = im.resize((156,156),Image.Resampling.LANCZOS)
        x, y=col*160,row*194
        sheet.paste(thumb,(x+2,y),thumb)
        draw.text((x+4,y+156),tab,fill='#ffffff')
        draw.text((x+4,y+172),world.name,fill='#abd4ac')
qa.mkdir(parents=True,exist_ok=True)
sheet_name = 'angles' if '--angles' in sys.argv else 'prototype' if proof else '-'.join(w.name for w in worlds) if len(worlds)<9 else 'wardrobe'
sheet.save(qa/(sheet_name+'.png'))
