import { NextResponse } from "next/server"
import { Schedule, ScheduleClass } from "@/types/schedule"
import { filterCancelledSiteSchedules } from "@/lib/cancelled-schedules"
import { normalizeRegionName, normalizeVenueName } from "@/lib/venue-display"
import { getSwimitClassDefinitions } from "@/lib/swimit-class-config"

const SWIMIT_SOURCE_URL = "https://swimit.vercel.app/"

interface SourceSchedule {
  id: number
  year: number
  location: string
  locationCode: string
  dateNum: number
  month: number
  venue: string
  address: string
  scheduleSummaryLines: string[]
}

const CENTER_MARKERS = [
  {
    region: "경기 김포",
    venue: "경기 김포 · 아스타스포츠센터",
    marker: "김포 아스타스포츠센터 (김포)",
    addressFallback: "김포한강9로76번길 63 4층 407호, 408호, 409호",
    classPrefix: "swimit-gimpo",
  },
  {
    region: "경기 화성",
    venue: "경기 화성 · 와이풀앤와이에스씨",
    marker: "수원 화성 와이풀앤와이에스씨 (화성)",
    addressFallback: "경기도 화성시 반정동 153번길 9-10",
    classPrefix: "swimit-hwaseong",
  },
  {
    region: "서울 목동",
    venue: "서울 목동 · 목동스포츠센터",
    marker: "서울 목동스포츠센터 (목동)",
    addressFallback: "서울 양천구 목동서로 130",
    classPrefix: "swimit-mokdong",
  },
  {
    region: "인천 청라",
    venue: "인천 청라 · 청라스카이스위밍",
    marker: "청라스카이스위밍 (인천)",
    addressFallback: "인천 서구 청라한내로 90 MK뷰 8층",
    classPrefix: "swimit-cheongna",
  },
  {
    region: "경기 동탄",
    venue: "경기 동탄 · 스윔스튜디오제이",
    marker: "스윔스튜디오제이 (동탄) (동탄)",
    addressFallback: "경기도 화성시 동탄구 동탄신리천로 414 경서타워 4층 스윔스튜디오제이",
    classPrefix: "swimit-dongtan",
  },
]

function normalizeText(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()
}

function makeDate(year: number, month: string, day: string) {
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
}

function getTodayKeyInKorea() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

function isUpcomingSchedule(date: string) {
  return date >= getTodayKeyInKorea()
}

function createClass(
  prefix: string,
  index: number,
  lane: string,
  name: string,
  time: string,
  seatStatus: string,
  bookingStatus: string
): ScheduleClass {
  return {
    id: `${prefix}-lane-${index}`,
    lane,
    name,
    time,
    coachName: "",
    seatStatus,
    bookingStatus,
    isOpen: bookingStatus !== "운영 없음",
    isCoachChecked: false,
  }
}

function createLaneClasses(prefix: string, time: string, region: string): ScheduleClass[] {
  if (prefix.includes("20261004")) {
    return [
      createClass(prefix, 1, "1레인", "평영", time, "1자리 남음", "결제가능", "김민재"),
      createClass(prefix, 2, "2레인", "접영", time, "마감임박", "결제가능", "이승윤"),
      createClass(prefix, 3, "3레인", "운영 없음", time, "", "운영 없음"),
      createClass(prefix, 4, "4레인", "운영 없음", time, "", "운영 없음"),
      createClass(prefix, 5, "5레인", "운영 없음", time, "", "운영 없음"),
    ]
  }

  if (prefix.includes("mokdong-20260920")) {
    return [
      createClass(prefix, 1, "1레인", "평영", time, "1자리 남음", "결제가능"),
      createClass(prefix, 2, "2레인", "접영 A", time, "마감임박", "결제가능"),
      createClass(prefix, 3, "3레인", "접영 B", time, "2자리 남음", "결제가능"),
      createClass(prefix, 4, "4레인", "자유형", time, "마감임박", "결제가능"),
      createClass(prefix, 5, "5레인", "저항 진단 프로그램", time, "1자리 남음", "결제가능"),
    ]
  }

  if (prefix.includes("dongtan-20260919")) {
    return [
      createClass(prefix, 1, "1레인", "자유형", time, "1자리 남음", "결제가능"),
      createClass(prefix, 2, "2레인", "평영", time, "마감임박", "결제가능"),
      createClass(prefix, 3, "3레인", "접영", time, "2자리 남음", "결제가능"),
    ]
  }

  if (prefix.includes("mokdong-20260830")) {
    return [
      createClass(prefix, 1, "1레인", "평영", time, "1자리 남음", "결제가능"),
      createClass(prefix, 2, "2레인", "접영", time, "마감임박", "결제가능"),
      createClass(prefix, 3, "3레인", "자유형", time, "2자리 남음", "결제가능"),
      createClass(prefix, 4, "4레인", "자유형", time, "마감임박", "결제가능"),
      createClass(prefix, 5, "5레인", "저항 진단 프로그램", time, "1자리 남음", "결제가능"),
      createClass(prefix, 6, "6레인", "저항 진단 프로그램", time, "마감임박", "결제가능"),
    ]
  }

  if (prefix.includes("dongtan-20261025")) {
    console.info("[SwimitSource] 10월 25일 동탄 진단 프로그램을 1부 시간표에 포함합니다.", {
      time,
    })
    return [
      createClass(prefix, 1, "1레인", "자유형", time, "1자리 남음", "결제가능"),
      createClass(prefix, 2, "2레인", "평영", time, "마감임박", "결제가능"),
      createClass(prefix, 3, "3레인", "접영", time, "2자리 남음", "결제가능"),
      createClass(prefix, 4, "4레인", "저항 진단 프로그램", time, "1자리 남음", "결제가능"),
    ]
  }

  if (region.includes("화성")) {
    return [
      createClass(prefix, 1, "1레인", "운영 없음", time, "", "운영 없음"),
      createClass(prefix, 2, "2레인", "자유형 A (초급)", time, "마감임박", "결제가능"),
      createClass(prefix, 3, "3레인", "평영 A (초급)", time, "2자리 남음", "결제가능"),
      createClass(prefix, 4, "4레인", "접영 A (초급)", time, "마감임박", "결제가능"),
      createClass(prefix, 5, "5레인", "운영 없음", time, "", "운영 없음"),
      createClass(prefix, 6, "6레인", "운영 없음", time, "", "운영 없음"),
    ]
  }

  if (region.includes("목동")) {
    return [
      createClass(prefix, 1, "1레인", "평영 A (초급)", time, "1자리 남음", "결제가능"),
      createClass(prefix, 2, "2레인", "평영 B (중급)", time, "마감임박", "결제가능"),
      createClass(prefix, 3, "3레인", "접영 A (초급)", time, "2자리 남음", "결제가능"),
      createClass(prefix, 4, "4레인", "접영 B (중급)", time, "마감임박", "결제가능"),
      createClass(prefix, 5, "5레인", "자유형 A (초급)", time, "1자리 남음", "결제가능"),
      createClass(prefix, 6, "6레인", "자유형 B (중급)", time, "마감임박", "결제가능"),
    ]
  }

  if (region.includes("인천") || region.includes("청라")) {
    return [
      createClass(prefix, 1, "1레인", "평영 A (초급)", time, "1자리 남음", "결제가능"),
      createClass(prefix, 2, "2레인", "접영 A (초급)", time, "마감임박", "결제가능"),
      createClass(prefix, 3, "3레인", "자유형 A (초급)", time, "2자리 남음", "결제가능"),
      createClass(prefix, 4, "4레인", "접영 B (중급)", time, "마감임박", "결제가능"),
    ]
  }

  if (region.includes("동탄")) {
    return [
      createClass(prefix, 1, "1레인", "평영 A (초급)", time, "1자리 남음", "결제가능"),
      createClass(prefix, 2, "2레인", "접영", time, "마감임박", "결제가능"),
      createClass(prefix, 3, "3레인", "자유형", time, "2자리 남음", "결제가능"),
      createClass(prefix, 4, "4레인", "접영 B (중급)", time, "마감임박", "결제가능"),
    ]
  }

  return [
    {
      id: `${prefix}-lane-1`,
      lane: "1레인",
      name: "평영 A (초급)",
      time,
      coachName: "",
      seatStatus: "1자리 남음",
      bookingStatus: "결제가능",
      isOpen: true,
      isCoachChecked: false,
    },
    {
      id: `${prefix}-lane-2`,
      lane: "2레인",
      name: "접영 A (초급)",
      time,
      coachName: "",
      seatStatus: "마감",
      bookingStatus: "예약대기",
      isOpen: true,
      isCoachChecked: false,
    },
    {
      id: `${prefix}-lane-3`,
      lane: "3레인",
      name: "접영 B (중급)",
      time,
      coachName: "",
      seatStatus: "2자리 남음",
      bookingStatus: "결제가능",
      isOpen: true,
      isCoachChecked: false,
    },
    {
      id: `${prefix}-lane-4`,
      lane: "4레인",
      name: "자유형 A (초급)",
      time,
      coachName: "",
      seatStatus: "마감임박",
      bookingStatus: "결제가능",
      isOpen: true,
      isCoachChecked: false,
    },
    {
      id: `${prefix}-lane-5`,
      lane: "5레인",
      name: "운영 없음",
      time,
      coachName: "",
      seatStatus: "",
      bookingStatus: "운영 없음",
      isOpen: false,
      isCoachChecked: false,
    },
  ]
}

function createSourceClasses(
  prefix: string,
  date: string,
  time: string,
  source: SourceSchedule
): ScheduleClass[] {
  const definitions = getSwimitClassDefinitions(
    date,
    [...source.scheduleSummaryLines, source.location, source.venue].join(" ")
  )

  if (!definitions) return createLaneClasses(prefix, time, source.locationCode)

  const classes = definitions.map((definition, index) =>
    createClass(
      prefix,
      index + 1,
      `${index + 1}레인`,
      definition.name,
      definition.time ?? time,
      "",
      "결제가능"
    )
  )

  console.info("[SwimitSource] 원본 일정 클래스 구성을 생성했습니다.", {
    date,
    classCount: classes.length,
    classNames: classes.map((item) => item.name),
  })

  return classes
}

function parseLaneClasses(block: string, prefix: string, time: string, region: string) {
  const laneMatches = [...block.matchAll(/([1-9]레인)\s+(.+?)\s+(1자리 남음|2자리 남음|3자리 남음|4자리 남음|5자리 남음|6자리 남음|7자리 남음|마감임박|마감)?\s*(결제가능|예약대기|운영 없음)/g)]

  if (laneMatches.length === 0) {
    return createLaneClasses(prefix, time, region)
  }

  return laneMatches.map((match, index) => {
    const lane = match[1]
    const bookingStatus = match[4]
    const name = match[2].trim() || (bookingStatus === "운영 없음" ? "운영 없음" : `${index + 1}부`)

    return {
      id: `${prefix}-lane-${index + 1}`,
      lane,
      name,
      time,
      coachName: "",
      seatStatus: match[3] || "",
      bookingStatus,
      isOpen: bookingStatus !== "운영 없음",
      isCoachChecked: false,
    }
  })
}

const REGION_ALIASES: Record<string, string> = {
  은평: "서울 은평구",
}

function getRegion(locationCode: string) {
  return normalizeRegionName(REGION_ALIASES[locationCode] || locationCode || "기타")
}

function getVenue(location: string, venue: string) {
  if (location.includes("화성")) return normalizeVenueName("수원 화성 와이풀앤와이에스씨")
  if (location.includes("목동")) return normalizeVenueName("서울 목동스포츠센터")
  if (location.includes("김포")) return normalizeVenueName("김포 아스타스포츠센터")
  if (location.includes("삼정") || location.includes("은평")) return normalizeVenueName("삼정스포츠 수영장")
  if (location.includes("청라")) return normalizeVenueName("청라스카이스위밍")
  if (location.includes("샤크베이") || venue.includes("샤크베이")) return normalizeVenueName("샤크베이 1호점")
  if (location.includes("스윔스튜디오제이") || location.includes("동탄")) return normalizeVenueName("스윔스튜디오제이")
  if (location.includes("부산") || venue.includes("조이풀스윔")) return normalizeVenueName("조이풀스윔")
  if (location.includes("송파") || venue.includes("헬스보이짐")) return normalizeVenueName("헬스보이짐")
  if (location.includes("대구") || venue.includes("올스위머")) return normalizeVenueName("올스위머 상인점")
  if (location.includes("북한산") || venue.includes("북한산힐스테이트")) {
    return normalizeVenueName("북한산힐스테이트3차")
  }
  return normalizeVenueName(location || venue)
}

function getClassPrefix(source: SourceSchedule, date: string) {
  if (source.locationCode === "김포") return `swimit-gimpo-${date.replaceAll("-", "")}`
  if (source.locationCode === "화성") return `swimit-hwaseong-${date.replaceAll("-", "")}`
  if (source.locationCode === "목동") return `swimit-mokdong-${date.replaceAll("-", "")}`
  if (source.locationCode === "인천" || source.locationCode === "청라") {
    return `swimit-cheongna-${date.replaceAll("-", "")}`
  }
  if (source.locationCode === "동탄") return `swimit-dongtan-${date.replaceAll("-", "")}`
  if (source.locationCode === "송파") return `swimit-songpa-${date.replaceAll("-", "")}`
  if (source.locationCode === "대구") return `swimit-daegu-${date.replaceAll("-", "")}`
  if (source.locationCode === "부산") return `swimit-busan-${date.replaceAll("-", "")}`
  if (source.locationCode === "은평") return `swimit-eunpyeong-${date.replaceAll("-", "")}`
  return `swimit-${source.id}-${date.replaceAll("-", "")}`
}

function getScriptUrls(html: string) {
  return [...html.matchAll(/src="([^"]+\.js[^"]*)"/g)].map((match) => {
    return new URL(match[1], SWIMIT_SOURCE_URL).toString()
  })
}

function extractScheduleArray(script: string): string | null {
  const startMatch = /(?:let|const|var)\s+\w+=(\[\{id:)/.exec(script)
  if (!startMatch || startMatch.index == null) return null

  const start = startMatch.index + startMatch[0].indexOf("[")
  let depth = 0
  let quote = ""
  let escaped = false

  for (let index = start; index < script.length; index += 1) {
    const character = script[index]
    if (quote) {
      if (escaped) escaped = false
      else if (character === "\\") escaped = true
      else if (character === quote) quote = ""
      continue
    }

    if (character === "\"" || character === "'" || character === "`") {
      quote = character
      continue
    }
    if (character === "[") depth += 1
    if (character === "]") depth -= 1
    if (depth === 0) return script.slice(start, index + 1)
  }

  return null
}

function extractEmbeddedSource(script: string) {
  const scheduleArray = extractScheduleArray(script)
  if (!scheduleArray || !scheduleArray.includes("scheduleSummaryLines")) return null

  // 특수 프로그램은 번들 내부의 축약 변수로 참조됩니다. 일정의 기본 필드만 안전하게 평가합니다.
  const serializableArray = scheduleArray.replace(
    /(?:specialClass|addonSpecialClass):[A-Za-z_$][\w$]*/g,
    (match) => `${match.split(":")[0]}:null`
  )

  try {
    const sourceSchedules = Function(`"use strict"; return (${serializableArray})`)() as SourceSchedule[]
    return { sourceSchedules }
  } catch (error) {
    console.warn("[SwimitSource] 번들 일정 데이터 정규화에 실패했습니다.", {
      message: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

async function parseEmbeddedSchedules(html: string) {
  for (const scriptUrl of getScriptUrls(html)) {
    const response = await fetch(scriptUrl, { cache: "no-store" })
    if (!response.ok) continue

    const script = await response.text()
    const embedded = extractEmbeddedSource(script)
    if (!embedded) continue

    console.info("[SwimitSource] 자바스크립트 번들에서 클래스 시간표를 찾았습니다.", {
      scriptUrl,
      scheduleCount: embedded.sourceSchedules.length,
    })

    const parsedSchedules = embedded.sourceSchedules.flatMap((source): Array<Omit<Schedule, "id" | "createdAt" | "isConfirmed">> => {
      const date = makeDate(source.year, String(source.month), String(source.dateNum))
      if (!isUpcomingSchedule(date)) return []

      const firstSummary = source.scheduleSummaryLines[0] ?? ""
      const firstTime =
        firstSummary.match(/(\d{1,2}:\d{2}\s*~\s*\d{1,2}:\d{2})/)?.[1]?.replace(/\s+/g, "") ||
        firstSummary.replace(/^1부\s*/, "").replace(/\s+/g, "")
      if (!firstTime) return []

      const classPrefix = getClassPrefix(source, date)
      const classes = createSourceClasses(classPrefix, date, firstTime, source)
      console.info("[SwimitSource] 코치 미배정 원본 시간표를 생성했습니다.", {
        date,
        venue: getVenue(source.location, source.venue),
        classCount: classes.length,
      })

      return [
        {
          date,
          region: getRegion(source.locationCode),
          venue: getVenue(source.location, source.venue),
          address: source.address,
          className: "수영 특강 일정",
          time: firstTime,
          coachName: "",
          classes,
        },
      ]
    })

    console.info("[SwimitSource] 지난 일정은 제외했습니다.", {
      sourceCount: embedded.sourceSchedules.length,
      upcomingCount: parsedSchedules.length,
    })

    return parsedSchedules
  }

  return []
}

function parseSchedules(pageText: string): Array<Omit<Schedule, "id" | "createdAt" | "isConfirmed">> {
  const pageYear = Number(pageText.match(/(\d{4})년\s*\d{1,2}월/)?.[1]) || new Date().getFullYear()

  const occurrences = CENTER_MARKERS.flatMap((center) => {
    const matches: Array<{ center: typeof center; start: number }> = []
    let start = pageText.indexOf(center.marker)

    while (start !== -1) {
      matches.push({ center, start })
      start = pageText.indexOf(center.marker, start + center.marker.length)
    }

    return matches
  }).sort((a, b) => a.start - b.start)

  return occurrences.flatMap(({ center, start }, index) => {
    const nextStart = occurrences[index + 1]?.start

    const block = pageText.slice(start, nextStart || undefined)
    const dateMatch = block.match(/(\d{1,2})월\s*(\d{1,2})일/)
    const timeMatch = block.match(/1부\s*([0-9]{1,2}:[0-9]{2}\s*~\s*[0-9]{1,2}:[0-9]{2})/)
    const addressMatch = block.match(/주소\s*(.+?)\s*예약\s*가능/)

    if (!dateMatch || !timeMatch) return []

    const date = makeDate(pageYear, dateMatch[1], dateMatch[2])
    const time = timeMatch[1].replace(/\s+/g, "")
    const classPrefix = `${center.classPrefix}-${date.replaceAll("-", "")}`

    if (!isUpcomingSchedule(date)) return []

    return [
      {
        date,
        region: center.region,
        venue: center.venue,
        address: addressMatch?.[1]?.trim() || center.addressFallback,
        className: "수영 특강 일정",
        time,
        coachName: "",
        classes: parseLaneClasses(block, classPrefix, time, center.region),
      },
    ]
  })
}

function mergeParsedSchedules(
  primary: Array<Omit<Schedule, "id" | "createdAt" | "isConfirmed">>,
  fallback: Array<Omit<Schedule, "id" | "createdAt" | "isConfirmed">>
) {
  const merged = [...primary]

  fallback.forEach((schedule) => {
    const exists = merged.some((item) => item.date === schedule.date && item.venue === schedule.venue)
    if (!exists) {
      merged.push(schedule)
    }
  })

  return merged.sort((a, b) => {
    const dateDiff = new Date(a.date).getTime() - new Date(b.date).getTime()
    if (dateDiff !== 0) return dateDiff
    return (a.time || "").localeCompare(b.time || "")
  })
}

export async function GET() {
  try {
    console.info("[SwimitSource] 스윔잇 공개 페이지에서 일정표를 가져옵니다.", {
      sourceUrl: SWIMIT_SOURCE_URL,
    })

    const response = await fetch(SWIMIT_SOURCE_URL, {
      cache: "no-store",
      headers: {
        "User-Agent": "swimit-schedule-sync/1.0",
      },
    })

    if (!response.ok) {
      throw new Error(`Swimit source responded with ${response.status}`)
    }

    const html = await response.text()
    const pageSchedules = parseSchedules(normalizeText(html))
    const embeddedSchedules = await parseEmbeddedSchedules(html)
    const schedules = filterCancelledSiteSchedules(
      mergeParsedSchedules(embeddedSchedules, pageSchedules)
    )

    console.info("[SwimitSource] 스윔잇 일정표 파싱이 완료되었습니다.", {
      embeddedCount: embeddedSchedules.length,
      pageCount: pageSchedules.length,
      scheduleCount: schedules.length,
    })

    return NextResponse.json({
      sourceUrl: SWIMIT_SOURCE_URL,
      fetchedAt: new Date().toISOString(),
      schedules,
    })
  } catch (error) {
    console.error("[SwimitSource] 스윔잇 일정표를 가져오지 못했습니다.", error)

    return NextResponse.json(
      {
        sourceUrl: SWIMIT_SOURCE_URL,
        fetchedAt: new Date().toISOString(),
        schedules: [],
        error: "스윔잇 공개 페이지에서 일정표를 가져오지 못했습니다.",
      },
      { status: 502 }
    )
  }
}
