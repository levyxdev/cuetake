import sys, struct, array
f32, = sys.argv[1:2]
data = array.array('f'); data.frombytes(open(f32,'rb').read())
times = [l.split() for l in open(f32 + '.times')]
i = 0
for host, st, n in times:
    n = int(n); host = float(host)
    for k in range(n):
        v = max(abs(data[(i + k) * 2]), abs(data[(i + k) * 2 + 1]))
        if v > 0.01:
            print(f"onset host {host + k / 48000:.4f}  peak-after {max(abs(x) for x in data[(i+k)*2:(i+k)*2+9600]):.4f}"); sys.exit()
    i += n
print("no onset")
