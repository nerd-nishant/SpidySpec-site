import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useRig } from '../context/RigContext';
import { applyDetectedSpecsToRig, detectPc, parseDxDiag } from '../lib/compatibility/browserDetect';

async function readReport(file: File) {
  if (file.size > 10 * 1024 * 1024) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
  return parseDxDiag(new TextDecoder(encoding).decode(bytes));
}

export function usePcDetection() {
  const { activeRig, scan, updateRig } = useRig();
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);

  // Ignore late results after navigating away, editing, or switching profiles.
  useEffect(() => {
    setDetecting(false);
    setError('');
    return () => { request.current++; };
  }, [activeRig]);

  async function run(file?: File) {
    const id = ++request.current;
    setDetecting(true);
    setError('');
    try {
      const hints = await (file ? readReport(file) : detectPc());
      if (request.current !== id) return;
      if (!hints) {
        setError(file ? 'Choose a valid English DxDiag text report.' : 'No hardware details were available in this browser.');
        return;
      }
      updateRig(applyDetectedSpecsToRig(activeRig, hints), hints);
    } catch {
      if (request.current === id) setError('Unable to read hardware details. You can enter your specs manually.');
    } finally {
      if (request.current === id) setDetecting(false);
    }
  }

  return { scan, detecting, error, run: () => run(), importReport: run, reset: () => setError('') };
}

interface Props {
  detection: ReturnType<typeof usePcDetection>;
  onReview?: () => void;
}

export function HardwareScanReport({ detection, onReview }: Props) {
  const { scan, error, detecting, importReport } = detection;
  if (!scan && !error) return null;
  const missing = [
    scan?.cpuConfidence !== 'exact' && 'CPU',
    scan?.gpuConfidence !== 'exact' && 'GPU',
    (!scan?.deviceMemoryHintGB || scan.ramIsCapped) && 'RAM',
    !scan?.freeStorageGB && 'free space',
    !scan?.osHint && 'OS',
  ].filter(Boolean);

  return (
    <div className="mt-4 border border-white/20 bg-[#0E0F1A] px-4 py-3 text-xs text-slate-300 space-y-2">
      <div role="status">
        {error && <p className="text-[#FFD600]">{error}</p>}
        {scan && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="font-bold text-[#22E56D] uppercase">{scan.detectionSource}</span>
            {scan.cleanCpuName && <span>CPU: <strong className="text-white">{scan.cleanCpuName}</strong></span>}
            {scan.logicalCores && <span>Logical processors: <strong className="text-white">{scan.logicalCores}</strong></span>}
            {scan.cleanGpuName && <span>GPU: <strong className="text-white">{scan.cleanGpuName}</strong></span>}
            {scan.deviceMemoryHintGB && (
              <span>RAM: <strong className="text-white">{scan.deviceMemoryHintGB} GB</strong>
                {scan.ramIsCapped && ' (browser estimate, may be capped)'}
              </span>
            )}
            {scan.freeStorageGB != null && <span>Free space: <strong className="text-white">{scan.freeStorageGB} GB</strong></span>}
            {scan.osHint && <strong className="text-white">{scan.osHint}</strong>}
          </div>
        )}
        {missing.length > 0 && (
          <p className="mt-2">
            Review {missing.join(', ')} before checking compatibility. Existing values for these fields were kept.{' '}
            {onReview
              ? <button className="cursor-pointer text-[#00E5FF] underline" onClick={onReview}>Review specs</button>
              : <Link className="text-[#00E5FF] underline" to="/my-rig">Review specs</Link>}
          </p>
        )}
      </div>
      {(!scan || scan.detectionSource === 'Browser scan' || error) && (
        <details>
          <summary className="cursor-pointer text-[#00E5FF]">Optional: Read more specs from Windows without installing anything</summary>
          <p className="my-2">
            Press Win + R, type <code>dxdiag</code> and press Enter. Choose Save All Information, then select the
            English .txt report here. It stays on this device.
          </p>
          <input type="file" accept=".txt,text/plain" aria-label="Read DxDiag report" disabled={detecting}
            className="max-w-full file:mr-3 file:cursor-pointer file:border file:border-white/25 file:px-3 file:py-1"
            onChange={event => {
              const file = event.target.files?.[0];
              if (file) void importReport(file);
              event.target.value = '';
            }} />
        </details>
      )}
    </div>
  );
}
