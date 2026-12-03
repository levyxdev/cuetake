import sys, array
d = array.array('f'); d.frombytes(open(sys.argv[1],'rb').read())
loud = [i for i in range(0, len(d) // 2, 48) if max(abs(d[2*i]), abs(d[2*i+1])) > 0.01]
print(f"heard {(loud[-1]-loud[0])/48000:.3f}s of tone" if loud else "silent")
