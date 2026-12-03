import sys, array
f32, sckout = sys.argv[1], sys.argv[2]
d = array.array('f'); d.frombytes(open(f32,'rb').read())
frames = [float(l.split()[1]) for l in open(sckout) if l.startswith('frame-onset')]
aud, i, last = [], 0, -9
prev_end = None; gaps = 0
for l in open(f32 + '.times'):
    host, st, n = l.split(); host = float(host); n = int(n)
    if prev_end is not None and abs(host - prev_end) > 0.002: gaps += 1
    prev_end = host + n / 48000
    for k in range(n):
        if abs(d[2*(i+k)]) > 0.02 and host + k/48000 - last > 1:
            last = host + k/48000; aud.append(last)
    i += n
print(f"{len(frames)} flashes, {len(aud)} clicks, {gaps} gaps in buffer host times")
lags = []
for a in aud:
    f = max([x for x in frames if x <= a + 0.5], default=None)
    if f is not None and abs(a - f) < 0.5: lags.append((a, a - f))
if lags:
    v = [l for _, l in lags]; n = len(v)
    print(f"lag audio-after-picture ms: min {min(v)*1000:.1f} median {sorted(v)[n//2]*1000:.1f} max {max(v)*1000:.1f}")
    t0 = lags[0][0]; xs = [a - t0 for a, _ in lags]; mx = sum(xs)/n; my = sum(v)/n
    slope = sum((x-mx)*(y-my) for x, y in zip(xs, v)) / sum((x-mx)**2 for x in xs)
    print(f"drift {slope*1000*60:.2f} ms per minute over {xs[-1]:.0f} s; first 3 {[round(x*1000,1) for x in v[:3]]} last 3 {[round(x*1000,1) for x in v[-3:]]}")
