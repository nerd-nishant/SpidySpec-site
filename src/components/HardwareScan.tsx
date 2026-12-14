import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useRig } from '../context/RigContext';
import { applyDetectedSpecsToRig, detectPc, parseDxDiag, savedDxDiag } from '../lib/compatibility/browserDetect';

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
  const fileInput = useRef<HTMLInputElement>(null);
  const saved = useMemo(() => savedDxDiag(activeRig), [activeRig]);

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

  return {
    scan: saved ?? scan,
    importedAt: activeRig.windowsReport?.importedAt,
    fileInput, detecting, error,
    run: () => saved ? fileInput.current?.click() : run(),
    importReport: run,
    reset: () => setError(''),
  };
}

interface Props {
  detection: ReturnType<typeof usePcDetection>;
  onReview?: () => void;
}

export function HardwareScanReport({ detection, onReview }: Props) {
  const { scan, error, detecting, importReport, importedAt, fileInput } = detection;
  if (!scan && !error) return null;
  const browserOnly = !scan || scan.detectionSource === 'Browser scan';
  const missing = [
    scan?.cpuConfidence !== 'exact' && 'CPU',
    scan?.gpuConfidence !== 'exact' && 'GPU',
    (!scan?.deviceMemoryHintGB || scan.ramIsCapped) && 'RAM',
    scan?.freeStorageGB == null && 'free space',
    !scan?.osHint && 'OS',
  ].filter(Boolean);
  const review = onReview
    ? <button className="cursor-pointer text-[#00E5FF] underline" onClick={onReview}>Review specs</button>
    : <Link className="text-[#00E5FF] underline" to="/my-rig">Review specs</Link>;

  return (
    <div className="mt-4 border border-white/20 bg-[#0E0F1A] px-4 py-3 text-xs text-slate-300 space-y-3">
      <div role="status" className="space-y-2">
        {error && <p className="text-[#FFD600]">{error}</p>}
        {browserOnly ? (
          <>
            <p className="font-display text-base font-extrabold italic text-white uppercase">
              Get exact specs from Windows
            </p>
            <p>
              Your browser limits access to hardware details. Import a Windows report for your CPU, GPU,
              installed RAM and drive space. No installation required.
            </p>
            {scan && (scan.cleanGpuName || scan.osHint) && (
              <p>Browser reports {[scan.cleanGpuName, scan.osHint].filter(Boolean).join(' · ')}</p>
            )}
          </>
        ) : (
          <>
            <p className="font-bold text-[#22E56D] uppercase">
              {scan.detectionSource}{' '}
              {importedAt && <span className="ml-2 font-normal normal-case text-slate-300">
                Imported {new Date(importedAt).toLocaleString()} · Free space as of this report
              </span>}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {scan.cleanCpuName && <span>CPU: <strong className="text-white">{scan.cleanCpuName}</strong></span>}
              {scan.logicalCores && <span>Logical processors: <strong className="text-white">{scan.logicalCores}</strong></span>}
              {scan.cleanGpuName && <span>GPU: <strong className="text-white">{scan.cleanGpuName}</strong></span>}
              {scan.deviceMemoryHintGB && <span>RAM: <strong className="text-white">{scan.deviceMemoryHintGB} GB</strong></span>}
              {scan.freeStorageGB != null && (
                <span>Free space: <strong className="text-white">{scan.freeStorageGB} GB
                  {scan.totalStorageGB != null && ` of ${scan.totalStorageGB} GB`}
                </strong></span>
              )}
              {scan.osHint && <strong className="text-white">{scan.osHint}</strong>}
            </div>
            {missing.length > 0 && (
              <p>Check {missing.join(', ')} manually. These fields could not be matched to your profile. {review}</p>
            )}
          </>
        )}
      </div>
      {(browserOnly || missing.length > 0) && (
        <div className="space-y-2">
          <p>Press <strong>Win + R</strong>, type <code>dxdiag</code> and press Enter.
            Choose <strong>Save All Information</strong> and save the English text file.</p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" className="sp-btn-red cursor-pointer px-4 py-2 font-display text-sm font-bold italic uppercase"
              disabled={detecting} onClick={() => fileInput.current?.click()}>
              Choose DxDiag.txt
            </button>
            {browserOnly && review}
          </div>
          <p className="text-slate-400">The file stays on this device. Only hardware details are saved in this browser.</p>
        </div>
      )}
      <input ref={fileInput} type="file" accept=".txt,text/plain" aria-label="Read DxDiag report" disabled={detecting}
        className="hidden" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void importReport(file);
        }} />
    </div>
  );
}
