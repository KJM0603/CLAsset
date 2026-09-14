import { useMemo, useState } from 'react';
import Button from '@/components/ui/Button';
import type { AssetResponse, AssetType } from './types';

interface AssetPickerDialogProps {
  type: AssetType;
  items: AssetResponse[];
  selectedCodes: string[];
  title?: string;
  description?: string;
  onClose: () => void;
  onConfirm: (codes: string[]) => void;
}

export default function AssetPickerDialog({
  type,
  items,
  selectedCodes,
  title,
  description,
  onClose,
  onConfirm,
}: AssetPickerDialogProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'code' | 'name'>('code');
  const [selected, setSelected] = useState(selectedCodes);
  const label = type === 'ETF' ? 'ETF' : '단일종목';
  const visibleItems = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('ko-KR');
    return items
      .filter(
        (item) =>
          !needle ||
          item.code.toLocaleLowerCase('ko-KR').includes(needle) ||
          item.name.toLocaleLowerCase('ko-KR').includes(needle),
      )
      .slice()
      .sort((a, b) =>
        sort === 'code'
          ? a.code.localeCompare(b.code)
          : a.name.localeCompare(b.name, 'ko-KR'),
      );
  }, [items, query, sort]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-0 sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-picker-title"
        className="flex h-svh max-h-none w-full max-w-2xl flex-col bg-card shadow-lg sm:h-auto sm:max-h-[85svh] sm:rounded-card"
      >
        <div className="border-b border-border p-5">
          <div className="flex items-center justify-between gap-4">
            <h2 id="asset-picker-title" className="text-title text-text-1">
              {title ?? `${label}를 골라요`}
            </h2>
            <Button type="button" variant="text" onClick={onClose}>
              닫기
            </Button>
          </div>
          <p className="mt-1 text-caption text-text-3">
            {description ??
              '종목은 시작일 기준으로 조회해요. 여러 개를 선택할 수 있어요.'}
          </p>
          <input
            autoFocus
            aria-label="종목명 또는 코드 검색"
            placeholder="종목명 또는 코드 검색"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="mt-4 h-control w-full rounded-control border border-border px-4"
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-caption text-text-3">
              {visibleItems.length}개 · {selected.length}개 선택
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={sort === 'code' ? 'primary' : 'secondary'}
                onClick={() => setSort('code')}
              >
                코드순
              </Button>
              <Button
                type="button"
                size="sm"
                variant={sort === 'name' ? 'primary' : 'secondary'}
                onClick={() => setSort('name')}
              >
                이름순
              </Button>
            </div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {visibleItems.length === 0 ? (
            <p className="rounded-control bg-surface-1 p-5 text-center text-text-3">
              검색 결과가 없어요. 종목명이나 코드를 다시 확인해 주세요.
            </p>
          ) : (
            <div className="space-y-2">
              {visibleItems.map((item) => {
                const checked = selected.includes(item.code);
                return (
                  <label
                    key={item.code}
                    className={`flex cursor-pointer items-center gap-3 rounded-control border p-4 ${checked ? 'border-primary bg-tint' : 'border-border'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelected((current) =>
                          checked
                            ? current.filter((code) => code !== item.code)
                            : [...current, item.code],
                        )
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate">{item.name}</strong>
                      <span className="text-caption text-text-3">
                        {item.code}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border p-5">
          <Button type="button" variant="secondary" onClick={onClose}>
            취소
          </Button>
          <Button type="button" onClick={() => onConfirm(selected)}>
            선택 완료
          </Button>
        </div>
      </div>
    </div>
  );
}
