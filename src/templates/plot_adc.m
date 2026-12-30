% ADC Studio | choose the exported *_samples.csv
[file,folder] = uigetfile('*.csv');
if isequal(file,0), return; end
data = readmatrix(fullfile(folder,file),'NumHeaderLines',1);
N = ADC_STUDIO_LENGTH; fs = ADC_STUDIO_RATE; osr = ADC_STUDIO_OSR; frames = ADC_STUDIO_FRAMES;
coeff = ADC_STUDIO_WINDOW;
assert(size(data,1)==N*frames)
x = reshape(data(:,2),N,frames);
t = 2*pi*(0:N-1)'/N;
w = cos(t*(0:numel(coeff)-1))*coeff(:);
mu = (w'*x)/sum(w);
X = fft(w.*(x-mu),[],1)/sum(w);
p = 4*mean(abs(X(1:floor(N/2)+1,:)).^2,2);
p(1) = p(1)/2;
if mod(N,2)==0, p(end) = p(end)/2; end
plot((0:floor(N/2))*fs/N,10*log10(max(p,1e-30)));
xline(fs/(2*osr),'--');
grid on; ylim([-160 5]);
xlabel('Frequency (Hz)'); ylabel('Magnitude (dBFS)');
