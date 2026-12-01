"""Helper for placing text-only blur boxes on a question's ORIGINAL figure.
  python3 blurtool.py grid QID            -> /tmp/blur/grid/QID_grid.png (2x, labelled 50px grid) + prints size
  python3 blurtool.py crop QID x y w h    -> /tmp/blur/grid/QID_crop.png (4x zoom of region, 10px grid)
  python3 blurtool.py preview QID 'x,y,w,h;x,y,w,h' -> /tmp/blur/grid/QID_preview.png: CURRENT blurred version + these extra boxes
Coordinates are ORIGINAL image pixels."""
import sys, json, gzip, base64, io
from PIL import Image, ImageDraw, ImageFilter
BANK='/tmp/blur/bank.json.gz'
d=json.load(gzip.open(BANK)); Q={q['id']:q for q in d['questions']}
def img(aid): return Image.open(io.BytesIO(base64.b64decode(d['assets'][aid]['data']))).convert('RGB')
cmd,qid=sys.argv[1],sys.argv[2]; q=Q[qid]; base=img(q['image']['assetId'])
if cmd=='grid':
    s=2; im=base.resize((base.width*s,base.height*s)); dr=ImageDraw.Draw(im)
    for x in range(0,base.width,50): dr.line([(x*s,0),(x*s,im.height)],fill=(255,0,0),width=1); dr.text((x*s+2,2),str(x),fill=(255,0,0))
    for y in range(0,base.height,50): dr.line([(0,y*s),(im.width,y*s)],fill=(0,0,255),width=1); dr.text((2,y*s+2),str(y),fill=(0,0,255))
    im.save(f'/tmp/blur/grid/{qid}_grid.png'); print(base.size, f'/tmp/blur/grid/{qid}_grid.png')
elif cmd=='crop':
    x,y,w,h=map(int,sys.argv[3:7]); s=4; c=base.crop((x,y,x+w,y+h)).resize((w*s,h*s)); dr=ImageDraw.Draw(c)
    for gx in range(x - x%10, x+w, 10):
        X=(gx-x)*s; dr.line([(X,0),(X,c.height)],fill=(255,0,0) if gx%50==0 else (255,180,180)); 
        if gx%50==0: dr.text((X+2,2),str(gx),fill=(255,0,0))
    for gy in range(y - y%10, y+h, 10):
        Y=(gy-y)*s; dr.line([(0,Y),(c.width,Y)],fill=(0,0,255) if gy%50==0 else (180,180,255))
        if gy%50==0: dr.text((2,Y+2),str(gy),fill=(0,0,255))
    c.save(f'/tmp/blur/grid/{qid}_crop.png'); print(f'/tmp/blur/grid/{qid}_crop.png')
elif cmd=='preview':
    rid=q['image'].get('redactedAssetId'); im=img(rid) if rid else base.copy()
    for b in (sys.argv[3].split(';') if len(sys.argv)>3 and sys.argv[3] else []):
        x,y,w,h=map(int,b.split(',')); pad=max(3,h//4)
        box=(max(0,x-pad),max(0,y-pad),min(im.width,x+w+pad),min(im.height,y+h+pad))
        im.paste(im.crop(box).filter(ImageFilter.GaussianBlur(max(4,h*0.45))),box)
    s=2; im.resize((im.width*s,im.height*s)).save(f'/tmp/blur/grid/{qid}_preview.png'); print(f'/tmp/blur/grid/{qid}_preview.png')
