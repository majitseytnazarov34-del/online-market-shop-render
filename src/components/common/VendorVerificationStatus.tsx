import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  Search,
} from 'lucide-react';
import {
  buildVendorLookupUrls,
  inspectUzbekPinfl,
  inspectUzbekStir,
  inspectVendorLegalAndDocs,
} from '../../lib/vendorVerification.ts';
import type { TranslationDictionary } from '../../i18n/types.ts';

interface FieldHintProps {
  t: TranslationDictionary;
}

export const StirFieldHint: React.FC<FieldHintProps & { taxId: string }> = ({ taxId, t }) => {
  const res = inspectUzbekStir(taxId);
  if (res.status === 'empty') {
    return (
      <p className="mt-1 text-[10px] text-slate-500 dark:text-zinc-400 flex items-center gap-1">
        <Info className="w-3 h-3 shrink-0" />
        <span>{t.vendors.stirStatusEmpty}</span>
      </p>
    );
  }
  if (res.status === 'valid') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        <span>{t.vendors.stirStatusValid}</span>
      </p>
    );
  }
  if (res.status === 'checksum_mismatch') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{t.vendors.stirStatusChecksumError}</span>
      </p>
    );
  }
  if (res.status === 'invalid_pattern') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-red-600 dark:text-red-400 flex items-center gap-1">
        <AlertCircle className="w-3 h-3 shrink-0" />
        <span>{t.vendors.stirStatusInvalidPattern}</span>
      </p>
    );
  }
  return (
    <p className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
      <AlertCircle className="w-3 h-3 shrink-0" />
      <span>{t.vendors.stirStatusIncomplete}</span>
    </p>
  );
};

export const PinflFieldHint: React.FC<FieldHintProps & { pinfl: string }> = ({ pinfl, t }) => {
  const res = inspectUzbekPinfl(pinfl);
  if (res.status === 'empty') {
    return (
      <p className="mt-1 text-[10px] text-slate-500 dark:text-zinc-400 flex items-center gap-1">
        <Info className="w-3 h-3 shrink-0" />
        <span>{t.vendors.pinflStatusEmpty}</span>
      </p>
    );
  }
  if (res.status === 'valid') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        <span>
          {t.vendors.pinflStatusValid}
          {res.birthYear ? ` (${res.birthYear})` : ''}
        </span>
      </p>
    );
  }
  if (res.status === 'checksum_mismatch') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{t.vendors.pinflStatusChecksumError}</span>
      </p>
    );
  }
  if (res.status === 'invalid_pattern') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-red-600 dark:text-red-400 flex items-center gap-1">
        <AlertCircle className="w-3 h-3 shrink-0" />
        <span>{t.vendors.pinflStatusInvalidPattern}</span>
      </p>
    );
  }
  if (res.status === 'invalid_structure') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-red-600 dark:text-red-400 flex items-center gap-1">
        <AlertCircle className="w-3 h-3 shrink-0" />
        <span>{t.vendors.pinflStatusInvalidStructure}</span>
      </p>
    );
  }
  return (
    <p className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
      <AlertCircle className="w-3 h-3 shrink-0" />
      <span>{t.vendors.pinflStatusIncomplete}</span>
    </p>
  );
};

export const LegalEntityHint: React.FC<FieldHintProps & { legalEntityName: string }> = ({
  legalEntityName,
  t,
}) => {
  const { legalEntity } = inspectVendorLegalAndDocs({ legalEntityName });
  if (legalEntity === 'empty') return null;
  if (legalEntity === 'suspicious') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{t.vendors.legalStatusSuspicious}</span>
      </p>
    );
  }
  return (
    <p className="mt-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
      <CheckCircle2 className="w-3 h-3 shrink-0" />
      <span>{t.vendors.legalStatusValid}</span>
    </p>
  );
};

export const DocumentNoteHint: React.FC<
  FieldHintProps & { businessType: string; documentNote: string }
> = ({ businessType, documentNote, t }) => {
  const { documentNote: status } = inspectVendorLegalAndDocs({ businessType, documentNote });
  if (status === 'empty') return null;
  if (status === 'import_recommended') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
        <Info className="w-3 h-3 shrink-0" />
        <span>{t.vendors.docNoteStatusImportHint}</span>
      </p>
    );
  }
  if (status === 'suspicious') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{t.vendors.docNoteStatusSuspicious}</span>
      </p>
    );
  }
  return (
    <p className="mt-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
      <CheckCircle2 className="w-3 h-3 shrink-0" />
      <span>{t.vendors.docNoteStatusValid}</span>
    </p>
  );
};

export const DocumentUrlHint: React.FC<FieldHintProps & { documentUrl: string }> = ({
  documentUrl,
  t,
}) => {
  const { documentUrl: status, safeDocumentUrl } = inspectVendorLegalAndDocs({ documentUrl });
  if (status === 'empty') return null;
  if (status === 'invalid') {
    return (
      <p className="mt-1 text-[10px] font-semibold text-red-600 dark:text-red-400 flex items-center gap-1">
        <AlertCircle className="w-3 h-3 shrink-0" />
        <span>{t.vendors.docUrlStatusInvalid}</span>
      </p>
    );
  }
  return (
    <div className="mt-1 flex items-center justify-between gap-2">
      <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        <span>{t.vendors.docUrlStatusValid}</span>
      </p>
      {safeDocumentUrl && (
        <a
          href={safeDocumentUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 shrink-0"
        >
          <ExternalLink className="w-3 h-3" />
          <span>{t.vendors.openDocumentLink}</span>
        </a>
      )}
    </div>
  );
};

export const VendorRegistryLookupBar: React.FC<{
  t: TranslationDictionary;
  taxId?: string | null;
  legalEntityName?: string | null;
  storeName?: string | null;
}> = ({ t, taxId, legalEntityName, storeName }) => {
  const { orginfoUrl, registrySearchUrl } = buildVendorLookupUrls({
    taxId,
    legalEntityName,
    storeName,
  });
  if (!orginfoUrl && !registrySearchUrl) return null;

  return (
    <div className="rounded-xl bg-white dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="min-w-0">
        <div className="text-[11px] font-bold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t.vendors.registryLookupTitle}</span>
        </div>
        <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
          {t.vendors.lookupHint}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {orginfoUrl && (
          <a
            href={orginfoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/35 text-[11px] font-bold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 transition"
          >
            <ExternalLink className="w-3 h-3" />
            <span>{t.vendors.openOrginfoBtn}</span>
          </a>
        )}
        {registrySearchUrl && (
          <a
            href={registrySearchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-200 dark:border-[#32343d] text-[11px] font-semibold text-slate-700 dark:text-zinc-200 inline-flex items-center gap-1 transition"
          >
            <ExternalLink className="w-3 h-3" />
            <span>{t.vendors.openRegistrySearchBtn}</span>
          </a>
        )}
      </div>
    </div>
  );
};
