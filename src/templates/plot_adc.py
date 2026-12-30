# ADC Studio | python plot_adc.py your_samples.csv
# Reproduce periodic window, weighted demeaning and linear power averaging.
import sys
import numpy as np
import matplotlib.pyplot as plt
N, fs, osr, frames = ADC_STUDIO_LENGTH, ADC_STUDIO_RATE, ADC_STUDIO_OSR, ADC_STUDIO_FRAMES
coeff = ADC_STUDIO_WINDOW
samples = np.loadtxt(sys.argv[1], delimiter=',', skiprows=1, usecols=1)
assert len(samples) == frames * N
x = samples.reshape((frames, N))
t = 2 * np.pi * np.arange(N) / N
w = sum(c*np.cos(k*t) for k,c in enumerate(coeff))
mu = (x @ w)[:,None] / w.sum()
f = np.fft.rfftfreq(N, d=1/fs)
power = np.mean(np.abs(np.fft.rfft(w*(x-mu), axis=1) / w.sum())**2, axis=0) * 4
power[0] *= .5
if N % 2 == 0:
    power[-1] *= .5
dbfs = 10*np.log10(np.maximum(power,1e-30))
plt.plot(f, dbfs, lw=.6)
plt.axvline(fs/2/osr, c='orange', ls='--', label='Bandwidth')
plt.xlabel('Frequency (Hz)')
plt.ylabel('Magnitude (dBFS)')
plt.ylim(-160, 5)
plt.grid(alpha=.25)
plt.legend()
plt.tight_layout()
plt.show()
