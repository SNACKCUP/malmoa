'use client'

import { useId, useState } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/malmoa/ui/alert-dialog'
import { useMinutesPrompt } from '@/hooks/malmoa/queries'
import type { Job } from '@/lib/malmoa/types'

const FIXED_ITEMS = '회의 제목 · 회의 개요 · 주요 논의 내용 · 핵심 요약 · 결정 사항 · 담당자별 실행 과제 · 일정 및 마감일 · 추가 확인이 필요한 사항'

/**
 * 'AI 프롬프트 수정': 회의록을 만들 때 AI에 보내는 작성 규칙을 고친 뒤 그 규칙으로 새로 만든다.
 * 고친 규칙은 이 작업에 저장되어 다시 시도할 때도 쓰인다. 출력 형식(8개 항목, JSON)은 앱이 읽어야 해서 고칠 수 없다.
 */
export function MinutesPromptDialog({
  job,
  hasMinutes,
  disabled,
  className,
  onStart,
}: {
  job: Job
  hasMinutes: boolean
  disabled: boolean
  className: string
  onStart: (rules: string) => void
}) {
  const editorId = useId()
  const [open, setOpen] = useState(false)
  const prompt = useMinutesPrompt(job.id, open)
  // 고치는 중인 값 (null이면 서버에 저장된 규칙)
  const [draft, setDraft] = useState<string | null>(null)
  const p = prompt.data
  const value = draft ?? p?.rules ?? ''
  const tooLong = !!p && value.length > p.maxLength
  const isDefault = !!p && value.trim() === p.defaultRules

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setDraft(null)
      }}
    >
      <AlertDialogTrigger asChild>
        <button type="button" className={className} disabled={disabled} title="AI에 보내는 회의록 작성 규칙을 고칩니다">
          📝 AI 프롬프트 수정
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[92dvh] overflow-y-auto data-[size=default]:max-w-[calc(100vw-2rem)] data-[size=default]:sm:max-w-3xl">
        <AlertDialogHeader>
          <AlertDialogTitle>📝 AI 프롬프트 수정</AlertDialogTitle>
          <AlertDialogDescription className="text-[12px] leading-relaxed">
            회의록을 만들 때 AI에 보내는 <b>작성 규칙</b>입니다. 고친 규칙은 이 회의에 저장되어, 다시 만들거나 다시 시도할 때도 쓰입니다.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {prompt.isError ? (
          <p className="text-[12px] text-[#c00000]">작성 규칙을 불러오지 못했습니다. {prompt.error.message}</p>
        ) : !p ? (
          <p className="py-6 text-center text-[12px] text-[#464653]">불러오는 중…</p>
        ) : (
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={editorId} className="text-[12px] font-bold">
                작성 규칙 {p.custom && draft === null && <span className="font-normal text-[#000080]">(이 회의에 맞게 고친 규칙)</span>}
              </label>
              {!isDefault && (
                <button type="button" className="text-[11px] text-[#000080] underline underline-offset-2" onClick={() => setDraft(p.defaultRules)}>
                  기본 규칙으로 되돌리기
                </button>
              )}
            </div>
            <textarea
              id={editorId}
              value={value}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              rows={12}
              className="max-h-[45dvh] min-h-40 w-full resize-y bg-white p-2 font-mono text-[12px] leading-relaxed outline-none w98-in"
            />
            <p className={tooLong ? 'text-[11px] font-bold text-[#c00000]' : 'text-[11px] text-[#464653]'}>
              {value.length.toLocaleString('ko-KR')} / {p.maxLength.toLocaleString('ko-KR')}자{!value.trim() && ' · 비워 두면 기본 규칙을 씁니다'}
            </p>
            <p className="bg-[#eeeeee] p-2 text-[11px] leading-relaxed text-[#404040] w98-in">
              고정된 부분 (고칠 수 없음): 회의록 항목 <b>{FIXED_ITEMS}</b>과 AI 응답 형식(JSON). 참석자 명단 규칙과 원문은 규칙 뒤에 자동으로 붙습니다.
            </p>
          </div>
        )}

        <p className="bg-[#ffffe1] p-2 text-[11px] leading-relaxed w98-flat">
          {hasMinutes && <>지금 회의록은 새 회의록으로 바뀌고 <b>직접 수정한 내용은 사라집니다.</b> </>}AI API가 호출되어 비용이 발생할 수 있습니다.
        </p>

        <AlertDialogFooter>
          <AlertDialogCancel>취소</AlertDialogCancel>
          <AlertDialogAction disabled={!p || tooLong} onClick={() => onStart(value)}>
            ✨ 이 규칙으로 {hasMinutes ? '다시 생성' : '만들기'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
