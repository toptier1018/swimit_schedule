export interface SwimitClassDefinition {
  name: string
  time?: string
}

// 원본 사이트에서 레인별 모집 인원이 분리되어 보이지 않는 특수 일정의 클래스 구성입니다.
// 키는 YYYY-MM-DD 형식이며, 원본 일정이 바뀌면 동기화 로그로 확인할 수 있습니다.
export const SWIMIT_CLASS_OVERRIDES: Record<string, SwimitClassDefinition[]> = {
  "2026-12-19": [
    { name: "접영" },
    { name: "평영" },
    { name: "자유형" },
  ],
  "2026-12-27": [
    { name: "자유형 장거리 집중반" },
    { name: "평영 장거리 집중반" },
    { name: "접영 장거리 집중반" },
    { name: "저항 진단 프로그램", time: "14:00~16:00" },
  ],
  "2027-01-09": [{ name: "자유형" }, { name: "접영" }],
  "2027-01-10": [
    { name: "자유형" },
    { name: "평영" },
    { name: "접영" },
    { name: "저항제로 훈련반 · 자유형" },
  ],
  "2027-01-16": [
    { name: "자유형" },
    { name: "평영" },
    { name: "접영" },
    { name: "스타트·턴 연결 특강" },
  ],
  "2027-01-23": [
    { name: "자유형" },
    { name: "평영" },
    { name: "접영" },
    { name: "저항제로 훈련반 · 자유형" },
  ],
  "2027-01-24": [
    { name: "자유형 A" },
    { name: "자유형 B" },
    { name: "평영" },
    { name: "접영 A" },
    { name: "접영 B" },
    { name: "저항제로 훈련반 · 자유형" },
  ],
  "2027-01-31": [
    { name: "자유형 장거리 집중반" },
    { name: "평영 장거리 집중반" },
    { name: "접영 장거리 집중반" },
    { name: "저항제로 훈련반 · 자유형", time: "14:00~16:00" },
  ],
}

export function getSwimitClassDefinitions(
  date: string,
  sourceText = ""
): SwimitClassDefinition[] | undefined {
  const override = SWIMIT_CLASS_OVERRIDES[date]
  if (override) return override

  const strokes = [...sourceText.matchAll(/자유형|평영|접영/g)].map((match) => match[0])
  const uniqueStrokes = [...new Set(strokes)]
  return uniqueStrokes.length ? uniqueStrokes.map((name) => ({ name })) : undefined
}
