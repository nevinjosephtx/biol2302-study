from PIL import Image
import os, glob, sys
out = sys.argv[1]
tot = 0
for k in ['IM','RS','DG','UR','RP']:
    os.makedirs(f'{out}/{k}', exist_ok=True)
    for f in sorted(glob.glob(f'png/{k}/*.png')):
        im = Image.open(f).convert('RGB')
        o = f'{out}/{k}/' + os.path.basename(f).replace('.png', '.webp')
        im.save(o, 'WEBP', quality=70, method=4)
        tot += os.path.getsize(o)
print(round(tot/1e6, 1), 'MB')
