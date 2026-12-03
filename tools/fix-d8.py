# Patch enjarify output so the rebuilt D8 runs on a desktop JVM:
#  1) class version -> 52 (interfaces with static methods)
#  2) Methodref constants whose owner is an interface -> InterfaceMethodref (tag 10 -> 11)
import os, struct, sys, subprocess
root = sys.argv[1]
def parse(b):
    n = struct.unpack('>H', b[8:10])[0]; i = 10; cp = [None]*n; k = 1
    while k < n:
        t = b[i]
        if t == 1: L = struct.unpack('>H', b[i+1:i+3])[0]; cp[k] = (t, i, b[i+3:i+3+L].decode('utf8', 'replace')); i += 3+L
        elif t in (3,4): cp[k]=(t,i,None); i += 5
        elif t in (5,6): cp[k]=(t,i,None); i += 9; k += 1
        elif t in (7,8,16,19,20): cp[k]=(t,i,struct.unpack('>H',b[i+1:i+3])[0]); i += 3
        elif t in (9,10,11,12,17,18): cp[k]=(t,i,struct.unpack('>HH',b[i+1:i+5])); i += 5
        elif t == 15: cp[k]=(t,i,None); i += 4
        else: raise ValueError('tag %d' % t)
        k += 1
    return cp, i
files = []; own_iface = set(); refs = set()
for r,_,fs in os.walk(root):
    for f in fs:
        if f.endswith('.class'): files.append(os.path.join(r,f))
data = {}
for p in files:
    b = bytearray(open(p,'rb').read()); cp, end = parse(b); data[p] = (b, cp)
    acc, this = struct.unpack('>HH', b[end:end+4])
    name = cp[cp[this][2]][2]
    if acc & 0x0200: own_iface.add(name)
    for e in cp:
        if e and e[0] == 10: refs.add(cp[cp[e[2][0]][2]][2])
own = set(os.path.relpath(p, root)[:-6].replace(os.sep,'/') for p in files)
ext = sorted(x for x in refs if x not in own and not x.startswith('['))
open('/tmp/ext.txt','w').write('\n'.join(ext))
src = 'public class IfCheck{public static void main(String[] a)throws Exception{for(String s:java.nio.file.Files.readAllLines(java.nio.file.Paths.get(a[0]))){try{if(Class.forName(s.replace("/","."),false,ClassLoader.getSystemClassLoader()).isInterface())System.out.println(s);}catch(Throwable t){}}}}'
open('/tmp/IfCheck.java','w').write(src)
subprocess.run(['javac','-d','/tmp','/tmp/IfCheck.java'], check=True, capture_output=True)
jdk_iface = set(subprocess.run(['java','-cp','/tmp','IfCheck','/tmp/ext.txt'], capture_output=True, text=True).stdout.split())
iface = own_iface | jdk_iface
nv = nt = 0
for p,(b,cp) in data.items():
    if b[7] < 52: b[6] = 0; b[7] = 52; nv += 1
    for e in cp:
        if e and e[0] == 10 and cp[cp[e[2][0]][2]][2] in iface: b[e[1]] = 11; nt += 1
    open(p,'wb').write(b)
print('version patched', nv, '| Methodref->InterfaceMethodref', nt, '| interfaces known', len(iface))
