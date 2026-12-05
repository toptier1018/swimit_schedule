import { Schedule, ScheduleChange, ScheduleClass } from "@/types/schedule"
import { isSupabaseConfigured } from "@/lib/supabase/client"
import {
  deleteScheduleFromDb,
  fetchAllSchedulesFromDb,
  fetchChangesFromDb,
  persistSchedulesInDb,
  updateChangeNotifiedInDb,
  upsertChangeInDb,
  upsertScheduleInDb,
} from "@/lib/supabase/schedule-repository"
import { syncScheduleToNotionApi } from "@/lib/notion/sync-client"
import {
  filterCancelledSiteSchedules,
  isCancelledSiteSchedule,
} from "@/lib/cancelled-schedules"
import { normalizeRegionName, normalizeVenueName } from "@/lib/venue-display"
import { getSwimitClassDefinitions } from "@/lib/swimit-class-config"

const STORAGE_KEY = "schedules"
const CHANGES_KEY = "schedule_changes"

function createClass(
  prefix: string,
  index: number,
  lane: string,
  name: string,
  time: string,
  seatStatus: string,
  bookingStatus: string,
  coachName = ""
): ScheduleClass {
  return {
    id: `${prefix}-lane-${index}`,
    lane,
    name,
    time,
    coachName,
    seatStatus,
    bookingStatus,
    isOpen: bookingStatus !== "운영 없음",
    isCoachChecked: false,
  }
}

function createSamjeongLaneClasses(prefix: string, time: string): ScheduleClass[] {
  return [
    createClass(prefix, 1, "1레인", "운영 없음", time, "", "운영 없음"),
    createClass(prefix, 2, "2레인", "운영 없음", time, "", "운영 없음"),
    createClass(prefix, 3, "3레인", "접영 A (초급)", time, "2자리 남음", "결제가능", "황선웅"),
    createClass(prefix, 4, "4레인", "운영 없음", time, "", "운영 없음"),
    createClass(prefix, 5, "5레인", "운영 없음", time, "", "운영 없음"),
    createClass(prefix, 6, "6레인", "자유형 B (중급)", time, "마감임박", "결제가능", "이정민"),
  ]
}

function createSwimitLaneClasses(prefix: string, time: string, region: string): ScheduleClass[] {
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

  if (region.includes("인천")) {
    return [
      createClass(prefix, 1, "1레인", "콘텐츠 촬영", time, "", "촬영", "박준희"),
      createClass(prefix, 2, "2레인", "콘텐츠 촬영", time, "", "촬영", "박준희"),
      createClass(prefix, 3, "3레인", "접영 A (초급)", time, "2자리 남음", "결제가능"),
      createClass(prefix, 4, "4레인", "자유형 B (중급)", time, "마감임박", "결제가능"),
    ]
  }

  if (region.includes("동탄")) {
    return [
      createClass(prefix, 1, "1레인", "접영", time, "1자리 남음", "결제가능", "신준혁"),
      createClass(prefix, 2, "2레인", "접영", time, "마감임박", "결제가능"),
      createClass(prefix, 3, "3레인", "자유형", time, "2자리 남음", "결제가능"),
      createClass(prefix, 4, "4레인", "촬영", time, "", "촬영", "김진훈"),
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

function createKnownSourceClasses(prefix: string, date: string, time: string, region: string) {
  const definitions = getSwimitClassDefinitions(date)
  if (!definitions) return createSwimitLaneClasses(prefix, time, region)

  return definitions.map((definition, index) =>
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
}

const SWIMIT_SITE_SCHEDULES: Array<Omit<Schedule, "id" | "createdAt" | "isConfirmed">> = [
  {
    date: "2026-06-14",
    region: "경기 김포",
    venue: "경기 김포 · 아스타스포츠센터",
    address: "김포한강9로76번길 63 4층 407호, 408호, 409호",
    className: "수영 특강 일정",
    time: "15:00~17:00",
    coachName: "",
    classes: createSwimitLaneClasses("swimit-gimpo-20260614", "15:00~17:00", "김포"),
  },
  {
    date: "2026-06-21",
    region: "경기 화성",
    venue: "경기 화성 · 와이풀앤와이에스씨",
    address: "경기도 화성시 반정동 153번길 9-10",
    className: "수영 특강 일정",
    time: "14:00~16:00",
    coachName: "",
    classes: createSwimitLaneClasses("swimit-hwaseong-20260621", "14:00~16:00", "화성"),
  },
  {
    date: "2026-06-28",
    region: "서울 목동",
    venue: "서울 목동 · 목동스포츠센터",
    address: "서울 양천구 목동서로 130",
    className: "수영 특강 일정",
    time: "14:00~16:00",
    coachName: "",
    classes: createSwimitLaneClasses("swimit-mokdong-20260628", "14:00~16:00", "목동"),
  },
  {
    date: "2026-07-05",
    region: "서울 은평구",
    venue: "서울 은평구 · 삼정스포츠 수영장",
    address: "서울 은평구 서오릉로 94 삼성타운아파트 지하2층",
    className: "수영 특강 일정",
    time: "09:00~11:00",
    coachName: "",
    classes: createSamjeongLaneClasses("swimit-samjeong-20260705", "09:00~11:00"),
  },
  {
    date: "2026-07-12",
    region: "인천 청라",
    venue: "인천 청라 · 청라스카이스위밍",
    address: "인천 서구 청라한내로 90 MK뷰 8층",
    className: "수영 특강 일정",
    time: "10:00~12:00",
    coachName: "",
    classes: createSwimitLaneClasses("swimit-cheongna-20260712", "10:00~12:00", "인천"),
  },
  {
    date: "2026-07-19",
    region: "경기 동탄",
    venue: "경기 동탄 · 스윔스튜디오제이",
    address: "경기도 화성시 동탄구 동탄신리천로 414 경서타워 4층 스윔스튜디오제이",
    className: "수영 특강 일정",
    time: "10:00~12:00",
    coachName: "",
    classes: createSwimitLaneClasses("swimit-dongtan-20260719", "10:00~12:00", "동탄"),
  },
  {
    date: "2026-07-26",
    region: "서울 목동",
    venue: "서울 목동 · 목동스포츠센터",
    address: "서울 양천구 목동서로 130",
    className: "수영 특강 일정",
    time: "10:00~12:00",
    coachName: "",
    classes: createSwimitLaneClasses("swimit-mokdong-20260726", "10:00~12:00", "목동"),
  },
  {
    date: "2026-10-25",
    region: "경기 동탄",
    venue: "경기 동탄 · 스윔스튜디오제이",
    address: "경기도 화성시 동탄구 동탄신리천로 414 경서타워 4층 스윔스튜디오제이",
    className: "수영 특강 일정",
    time: "14:00~16:00",
    coachName: "",
    classes: createSwimitLaneClasses("swimit-dongtan-20261025", "14:00~16:00", "동탄"),
  },
  {
    date: "2026-12-19",
    region: "서울 송파",
    venue: "서울 송파 · 헬스보이짐",
    address: "서울특별시 송파구 송파대로 260 제일 오피스텔 B1~B3",
    className: "수영 특강 일정",
    time: "17:15~19:15",
    coachName: "",
    classes: createKnownSourceClasses("swimit-songpa-20261219", "2026-12-19", "17:15~19:15", "송파"),
  },
  {
    date: "2026-12-27",
    region: "경기 동탄",
    venue: "경기 동탄 · 스윔스튜디오제이",
    address: "경기도 화성시 동탄구 동탄신리천로 414 경서타워 4층 스윔스튜디오제이",
    className: "영법별 장거리 집중 특강",
    time: "14:00~17:00",
    coachName: "",
    classes: createKnownSourceClasses("swimit-dongtan-20261227", "2026-12-27", "14:00~17:00", "동탄"),
  },
  {
    date: "2027-01-09",
    region: "대구",
    venue: "대구 · 올스위머 상인점",
    address: "대구 달서구 월곡로 330 지하1층",
    className: "수영 특강 일정",
    time: "16:30~18:30",
    coachName: "",
    classes: createKnownSourceClasses("swimit-daegu-20270109", "2027-01-09", "16:30~18:30", "대구"),
  },
  {
    date: "2027-01-10",
    region: "부산",
    venue: "부산 · 조이풀스윔",
    address: "부산광역시 부산진구 백양관문로 20 현대빌딩 지하 1, 2층",
    className: "수영 특강 일정",
    time: "14:00~16:00",
    coachName: "",
    classes: createKnownSourceClasses("swimit-busan-20270110", "2027-01-10", "14:00~16:00", "부산"),
  },
  {
    date: "2027-01-16",
    region: "서울 은평",
    venue: "서울 은평 · 북한산힐스테이트3차",
    address: "서울시 은평구 불광로 122-10 커뮤니티센터",
    className: "수영 특강 일정",
    time: "17:00~19:00",
    coachName: "",
    classes: createKnownSourceClasses("swimit-eunpyeong-20270116", "2027-01-16", "17:00~19:00", "은평"),
  },
  {
    date: "2027-01-23",
    region: "서울 송파",
    venue: "서울 송파 · 헬스보이짐",
    address: "서울특별시 송파구 송파대로 260 제일 오피스텔 B1~B3",
    className: "수영 특강 일정",
    time: "17:15~19:15",
    coachName: "",
    classes: createKnownSourceClasses("swimit-songpa-20270123", "2027-01-23", "17:15~19:15", "송파"),
  },
  {
    date: "2027-01-24",
    region: "서울 목동",
    venue: "서울 목동 · 목동스포츠센터",
    address: "서울특별시 양천구 목동서로 130 목동스포츠센터",
    className: "수영 특강 일정",
    time: "14:00~16:00",
    coachName: "",
    classes: createKnownSourceClasses("swimit-mokdong-20270124", "2027-01-24", "14:00~16:00", "목동"),
  },
  {
    date: "2027-01-31",
    region: "경기 동탄",
    venue: "경기 동탄 · 스윔스튜디오제이",
    address: "경기도 화성시 동탄구 동탄신리천로 414 경서타워 4층 스윔스튜디오제이",
    className: "영법별 장거리 집중 특강",
    time: "14:00~17:00",
    coachName: "",
    classes: createKnownSourceClasses("swimit-dongtan-20270131", "2027-01-31", "14:00~17:00", "동탄"),
  },
]

interface SwimitSourceResponse {
  schedules?: Array<Omit<Schedule, "id" | "createdAt" | "isConfirmed">>
  fetchedAt?: string
  sourceUrl?: string
}

function createId() {
  return crypto.randomUUID()
}

function normalizeClass(item: Partial<ScheduleClass>, fallbackIndex: number): ScheduleClass {
  return {
    id: item.id || createId(),
    name: item.name || `${fallbackIndex + 1}부`,
    lane: item.lane || `${fallbackIndex + 1}레인`,
    time: item.time || "",
    coachName: item.coachName || "",
    seatStatus: item.seatStatus || "",
    bookingStatus: item.bookingStatus || "",
    isOpen: item.isOpen ?? item.name !== "운영 없음",
    isCoachChecked: Boolean(item.isCoachChecked),
    checkedAt: item.checkedAt,
    studentSupplies: item.studentSupplies ?? [],
    cancellationReason: item.cancellationReason,
    cancelledAt: item.cancelledAt,
  }
}

function normalizeSchedule(schedule: Schedule): Schedule {
  const classes = schedule.classes?.length
    ? schedule.classes.map(normalizeClass)
    : [
        normalizeClass(
          {
            name: schedule.className || "1부",
            time: schedule.time || "",
            coachName: schedule.coachName || "",
            isCoachChecked: schedule.isConfirmed || false,
          },
          0
        ),
      ]

  const primaryClass = classes[0]

  return {
    ...schedule,
    region: normalizeRegionName(schedule.region || ""),
    venue: normalizeVenueName(schedule.venue || ""),
    className: schedule.className || primaryClass.name,
    time: schedule.time || primaryClass.time,
    coachName: schedule.coachName || primaryClass.coachName,
    classes,
  }
}

function mergeSiteClassesIntoExisting(
  existingClasses: ScheduleClass[],
  siteClasses: ScheduleClass[],
  scheduleTime: string
): ScheduleClass[] {
  const siteLanes = new Set(siteClasses.map((item) => item.lane))
  const mergedClasses = siteClasses.map((siteClass) => {
    const existingClass = existingClasses.find((item) => item.lane === siteClass.lane)
    if (!existingClass) {
      return {
        ...siteClass,
        id: createId(),
      }
    }

    return {
      ...existingClass,
      name: siteClass.name,
      time: siteClass.time || scheduleTime,
      seatStatus: siteClass.seatStatus,
      bookingStatus: siteClass.bookingStatus,
      isOpen: siteClass.isOpen,
    }
  })

  const retainedAssignedClasses = existingClasses
    .filter((item) => !siteLanes.has(item.lane) && (item.coachName || item.isCoachChecked))
    .map((item) => ({
      ...item,
      isOpen: false,
      bookingStatus: "운영 없음",
      seatStatus: "",
    }))

  const preservedCoachCount = mergedClasses.filter((item) => item.coachName).length
  console.info("[ScheduleSync] 원본 레인 시간표를 병합했습니다.", {
    sourceLaneCount: siteClasses.length,
    preservedCoachCount,
    retainedAssignedLaneCount: retainedAssignedClasses.length,
  })

  return [...mergedClasses, ...retainedAssignedClasses]
}

function applyKnownScheduleCorrections(schedule: Schedule): Schedule {
  const isDongtanOctober25 =
    schedule.date === "2026-10-25" &&
    normalizeVenueName(schedule.venue) === normalizeVenueName("스윔스튜디오제이")

  let correctedSchedule = schedule

  if (isDongtanOctober25) {
    const existingFourthLane = schedule.classes.find((item) => item.lane === "4레인")
    const fourthLane: ScheduleClass = existingFourthLane
      ? {
          ...existingFourthLane,
          name: "저항 진단 프로그램",
          time: schedule.time,
          isOpen: true,
        }
      : createClass(
          "swimit-dongtan-20261025",
          4,
          "4레인",
          "저항 진단 프로그램",
          schedule.time,
          "1자리 남음",
          "결제가능"
        )

    const classes = schedule.classes.some((item) => item.lane === "4레인")
      ? schedule.classes.map((item) => (item.lane === "4레인" ? fourthLane : item))
      : [...schedule.classes, fourthLane]

    console.info("[ScheduleSync] 10월 25일 동탄 저항 진단 프로그램을 1부 시간으로 합쳤습니다.", {
      scheduleId: schedule.id,
      time: schedule.time,
      preservedCoach: Boolean(fourthLane.coachName),
    })

    correctedSchedule = { ...schedule, classes }
  }

  if (correctedSchedule.date === "2026-11-08") {
    const laneDefinitions = [
      { lane: "1레인", name: "접영" },
      { lane: "2레인", name: "자유형" },
    ]
    const classes = laneDefinitions.map(({ lane, name }, index) => {
      const existingClass = correctedSchedule.classes.find((item) => item.lane === lane)
      return existingClass
        ? {
            ...existingClass,
            name,
            time: correctedSchedule.time,
            isOpen: true,
            bookingStatus:
              existingClass.bookingStatus === "운영 없음" ? "결제가능" : existingClass.bookingStatus,
          }
        : createClass(
            "swimit-20261108",
            index + 1,
            lane,
            name,
            correctedSchedule.time,
            "",
            "결제가능"
          )
    })

    if (JSON.stringify(classes) !== JSON.stringify(correctedSchedule.classes)) {
      console.info("[ScheduleSync] 11월 8일 특강을 접영·자유형 2개 레인으로 변경했습니다.", {
        scheduleId: correctedSchedule.id,
        lanes: classes.map((item) => `${item.lane} ${item.name}`),
      })
    }

    return { ...correctedSchedule, classes }
  }

  if (correctedSchedule.date === "2026-11-22") {
    const laneDefinitions = [
      { lane: "1레인", name: "평영" },
      { lane: "2레인", name: "접영" },
      { lane: "3레인", name: "자유형 A" },
      { lane: "4레인", name: "자유형 B" },
    ]
    const classes = laneDefinitions.map(({ lane, name }, index) => {
      const existingClass = correctedSchedule.classes.find((item) => item.lane === lane)
      return existingClass
        ? {
            ...existingClass,
            name,
            time: correctedSchedule.time,
            isOpen: true,
            bookingStatus:
              existingClass.bookingStatus === "운영 없음" ? "결제가능" : existingClass.bookingStatus,
          }
        : createClass(
            "swimit-20261122",
            index + 1,
            lane,
            name,
            correctedSchedule.time,
            "",
            "결제가능"
          )
    })

    if (JSON.stringify(classes) !== JSON.stringify(correctedSchedule.classes)) {
      console.info("[ScheduleSync] 11월 22일 특강을 요청한 4개 레인으로 변경했습니다.", {
        scheduleId: correctedSchedule.id,
        lanes: classes.map((item) => `${item.lane} ${item.name}`),
      })
    }

    return { ...correctedSchedule, classes }
  }

  if (correctedSchedule.date === "2026-11-29") {
    const laneDefinitions = [
      { lane: "1레인", name: "장거리 접영" },
      { lane: "2레인", name: "장거리 자유형" },
    ]
    const classes = laneDefinitions.map(({ lane, name }, index) => {
      const existingClass = correctedSchedule.classes.find((item) => item.lane === lane)
      return existingClass
        ? {
            ...existingClass,
            name,
            time: correctedSchedule.time,
            isOpen: true,
            bookingStatus:
              existingClass.bookingStatus === "운영 없음" ? "결제가능" : existingClass.bookingStatus,
          }
        : createClass(
            "swimit-20261129",
            index + 1,
            lane,
            name,
            correctedSchedule.time,
            "",
            "결제가능"
          )
    })

    if (JSON.stringify(classes) !== JSON.stringify(correctedSchedule.classes)) {
      console.info("[ScheduleSync] 11월 29일 특강을 장거리 2개 클래스로 변경했습니다.", {
        scheduleId: correctedSchedule.id,
        lanes: classes.map((item) => `${item.lane} ${item.name}`),
      })
    }

    return { ...correctedSchedule, classes }
  }

  if (correctedSchedule.date !== "2026-10-18") return correctedSchedule

  const targetClasses = correctedSchedule.classes.filter((item) => item.name === "접영 B (중급)")
  const changedClasses = correctedSchedule.classes.map((item) =>
    item.name === "접영 B (중급)" ? { ...item, name: "스타트" } : item
  )

  if (targetClasses.length > 0) {
    console.info("[ScheduleSync] 10월 18일 접영 B (중급)을 스타트로 변경했습니다.", {
      scheduleId: correctedSchedule.id,
      changedCount: targetClasses.length,
    })
  }

  return { ...correctedSchedule, classes: changedClasses }
}

function isSameSiteSchedule(schedule: Schedule, siteSchedule: Omit<Schedule, "id" | "createdAt" | "isConfirmed">) {
  // 같은 날짜 + 같은 장소면 동일 일정으로 봅니다.
  // (지역명을 "은평" -> "서울 은평구"처럼 바꿔도 중복이 생기지 않도록 region은 비교하지 않습니다.)
  if (schedule.date !== siteSchedule.date) return false

  const isSameVenue =
    normalizeVenueName(schedule.venue) === normalizeVenueName(siteSchedule.venue)
  const isSameAddress =
    Boolean(schedule.address && siteSchedule.address) &&
    schedule.address.trim() === siteSchedule.address.trim()

  // 원본 사이트의 장소명만 바뀌어도 같은 주소·날짜의 일정은 중복 생성하지 않습니다.
  return isSameVenue || isSameAddress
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

function timeToMinutes(value: string): number | null {
  const matched = value.trim().match(/(\d{1,2}):(\d{2})/)
  if (!matched) return null
  return Number(matched[1]) * 60 + Number(matched[2])
}

function getScheduleEndMinutes(time: string): number | null {
  const parts = time.split("~")
  const end = parts.length > 1 ? parts[1] : parts[0]
  return end ? timeToMinutes(end) : null
}

function getKoreaNowMinutes(): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date())
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0")
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0")
  return hour * 60 + minute
}

// 수업 종료 시각이 지나면 화면에서만 숨깁니다. (DB·노션 데이터는 그대로 보존)
function isScheduleVisibleNow(date: string, time: string): boolean {
  const todayKey = getTodayKeyInKorea()
  if (date > todayKey) return true
  if (date < todayKey) return false

  const endMinutes = getScheduleEndMinutes(time)
  if (endMinutes == null) return true
  return getKoreaNowMinutes() <= endMinutes
}

async function finalizeSchedules(schedules: Schedule[]): Promise<Schedule[]> {
  const active = schedules.filter((schedule) => !isCancelledSiteSchedule(schedule.date, schedule.venue))
  const visible = active.filter((schedule) => isScheduleVisibleNow(schedule.date, schedule.time))

  if (visible.length !== schedules.length) {
    console.info("[ScheduleSync] 종료·취소된 일정을 화면에서 숨겼습니다. (데이터는 보존)", {
      total: schedules.length,
      visible: visible.length,
      hidden: schedules.length - visible.length,
    })
  }

  return visible
}

async function pushScheduleToNotion(schedule: Schedule | null | undefined): Promise<void> {
  if (!schedule) return
  await syncScheduleToNotionApi(schedule)
}

function readLocalSchedules(): Schedule[] {
  if (typeof window === "undefined") return []
  const data = localStorage.getItem(STORAGE_KEY)
  return data ? JSON.parse(data).map(normalizeSchedule) : []
}

async function migrateLocalStorageToSupabaseIfNeeded(): Promise<void> {
  if (typeof window === "undefined" || !isSupabaseConfigured()) return

  const existing = await fetchAllSchedulesFromDb()
  if (existing.length > 0) return

  const localSchedules = readLocalSchedules()
  if (localSchedules.length === 0) return

  await persistSchedulesInDb(localSchedules)
  console.info("[Supabase] 브라우저에 있던 일정을 Supabase로 옮겼습니다.", {
    count: localSchedules.length,
  })
}

export async function getSchedules(): Promise<Schedule[]> {
  if (typeof window === "undefined") return []

  if (!isSupabaseConfigured()) {
    console.warn("[ScheduleSync] Supabase 미설정 — localStorage를 사용합니다.")
    const data = localStorage.getItem(STORAGE_KEY)
    if (!data) return finalizeSchedules(await syncSwimitSchedules())
    const schedules = JSON.parse(data).map(normalizeSchedule)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(schedules))
    return finalizeSchedules(await syncSwimitSchedules())
  }

  await migrateLocalStorageToSupabaseIfNeeded()
  let schedules = await fetchAllSchedulesFromDb()

  if (schedules.length === 0) {
    console.info("[ScheduleSync] DB가 비어 있어 기본 스윔잇 일정을 넣습니다.")
    return syncSwimitSchedules()
  }

  schedules = schedules.map(normalizeSchedule)
  return finalizeSchedules(await syncSwimitSchedulesWithExisting(schedules))
}

export async function saveSchedule(
  schedule: Omit<Schedule, "id" | "createdAt" | "isConfirmed">
): Promise<Schedule> {
  const newSchedule = normalizeSchedule({
    ...schedule,
    id: createId(),
    isConfirmed: false,
    createdAt: new Date().toISOString(),
  })

  if (isSupabaseConfigured()) {
    await upsertScheduleInDb(newSchedule)
  } else {
    const schedules = readLocalSchedules()
    schedules.push(newSchedule)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(schedules))
  }

  console.info("[ScheduleSync] 새 일정이 저장되었습니다.", {
    date: newSchedule.date,
    venue: newSchedule.venue,
    classCount: newSchedule.classes.length,
  })
  await pushScheduleToNotion(newSchedule)
  return newSchedule
}

export async function deleteSchedule(id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    await deleteScheduleFromDb(id)
    return
  }

  const schedules = readLocalSchedules().filter((s) => s.id !== id)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(schedules))
}

export async function updateSchedule(
  id: string,
  updates: Partial<Omit<Schedule, "id" | "createdAt">>
): Promise<{ schedule: Schedule | null; change: ScheduleChange | null }> {
  const schedules = isSupabaseConfigured() ? await fetchAllSchedulesFromDb() : readLocalSchedules()
  const index = schedules.findIndex((s) => s.id === id)
  if (index === -1) return { schedule: null, change: null }

  const oldSchedule = schedules[index]
  let change: ScheduleChange | null = null

  if (updates.coachName && updates.coachName !== oldSchedule.coachName) {
    change = {
      id: crypto.randomUUID(),
      scheduleId: id,
      previousCoach: oldSchedule.coachName,
      newCoach: updates.coachName,
      changedAt: new Date().toISOString(),
      notified: false,
    }
    await saveChange(change)
  }

  const mergedClasses = updates.classes?.map((item, classIndex) =>
    normalizeClass(
      {
        ...oldSchedule.classes[classIndex],
        ...item,
      },
      classIndex
    )
  )

  const updated = normalizeSchedule({
    ...oldSchedule,
    ...updates,
    ...(mergedClasses ? { classes: mergedClasses } : {}),
    updatedAt: new Date().toISOString(),
  })

  schedules[index] = updated

  if (isSupabaseConfigured()) {
    await upsertScheduleInDb(updated)
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(schedules))
  }

  console.info("[ScheduleSync] 일정이 수정되었습니다.", {
    scheduleId: id,
    date: updated.date,
    venue: updated.venue,
  })
  await pushScheduleToNotion(updated)
  return { schedule: updated, change }
}

export async function confirmSchedule(id: string): Promise<Schedule | null> {
  const schedules = isSupabaseConfigured() ? await fetchAllSchedulesFromDb() : readLocalSchedules()
  const index = schedules.findIndex((s) => s.id === id)
  if (index === -1) return null

  const updated = {
    ...schedules[index],
    isConfirmed: true,
    updatedAt: new Date().toISOString(),
  }
  schedules[index] = updated

  if (isSupabaseConfigured()) {
    await upsertScheduleInDb(updated)
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(schedules))
  }

  console.info("[ScheduleSync] 일정 확정 상태가 저장되었습니다.", { scheduleId: id })
  return updated
}

export async function setClassChecked(
  scheduleId: string,
  classId: string,
  isChecked: boolean,
  studentSupplies?: string[]
): Promise<Schedule | null> {
  const schedules = isSupabaseConfigured() ? await fetchAllSchedulesFromDb() : readLocalSchedules()
  const scheduleIndex = schedules.findIndex((s) => s.id === scheduleId)
  if (scheduleIndex === -1) return null

  const schedule = schedules[scheduleIndex]
  const classes = schedule.classes.map((item) =>
    item.id === classId
      ? {
          ...item,
          isCoachChecked: isChecked,
          checkedAt: isChecked ? new Date().toISOString() : undefined,
          studentSupplies: isChecked ? studentSupplies ?? [] : [],
          cancellationReason: isChecked ? undefined : item.cancellationReason,
          cancelledAt: isChecked ? undefined : item.cancelledAt,
        }
      : item
  )

  const updated = {
    ...schedule,
    classes,
    updatedAt: new Date().toISOString(),
  }
  schedules[scheduleIndex] = updated

  if (isSupabaseConfigured()) {
    await upsertScheduleInDb(updated)
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(schedules))
  }

  console.info("[ScheduleSync] 코치 클래스 확인 상태가 저장되었습니다.", {
    scheduleId,
    classId,
    isChecked,
    studentSupplies: isChecked ? studentSupplies ?? [] : [],
  })
  await pushScheduleToNotion(updated)
  return updated
}

export async function cancelClassAssignment(
  scheduleId: string,
  classId: string,
  reason: string
): Promise<Schedule | null> {
  const schedules = isSupabaseConfigured() ? await fetchAllSchedulesFromDb() : readLocalSchedules()
  const scheduleIndex = schedules.findIndex((s) => s.id === scheduleId)
  if (scheduleIndex === -1) return null

  const schedule = schedules[scheduleIndex]
  const classes = schedule.classes.map((item) =>
    item.id === classId
      ? {
          ...item,
          isCoachChecked: false,
          checkedAt: undefined,
          cancellationReason: reason,
          cancelledAt: new Date().toISOString(),
        }
      : item
  )

  const updated = {
    ...schedule,
    classes,
    updatedAt: new Date().toISOString(),
  }
  schedules[scheduleIndex] = updated

  if (isSupabaseConfigured()) {
    await upsertScheduleInDb(updated)
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(schedules))
  }

  console.info("[ScheduleSync] 코치 배정 취소 사유가 저장되었습니다.", {
    scheduleId,
    classId,
    reason,
  })
  await pushScheduleToNotion(updated)
  return updated
}

export async function syncSwimitSchedules(): Promise<Schedule[]> {
  const existing = isSupabaseConfigured()
    ? await fetchAllSchedulesFromDb()
    : readLocalSchedules()
  return finalizeSchedules(await mergeSwimitSchedules(SWIMIT_SITE_SCHEDULES, existing))
}

async function syncSwimitSchedulesWithExisting(existing: Schedule[]): Promise<Schedule[]> {
  return mergeSwimitSchedules(SWIMIT_SITE_SCHEDULES, existing)
}

export async function syncSwimitSchedulesFromRemote(): Promise<Schedule[]> {
  if (typeof window === "undefined") return []

  try {
    console.info("[ScheduleSync] 스윔잇 사이트에서 최신 일정표를 요청합니다.")

    const response = await fetch("/api/swimit-schedules", {
      cache: "no-store",
    })

    if (!response.ok) {
      throw new Error(`Failed to fetch Swimit schedules: ${response.status}`)
    }

    const data = (await response.json()) as SwimitSourceResponse
    const sourceSchedules = data.schedules?.length ? data.schedules : SWIMIT_SITE_SCHEDULES

    console.info("[ScheduleSync] 스윔잇 사이트 최신 일정표를 받았습니다.", {
      sourceUrl: data.sourceUrl,
      fetchedAt: data.fetchedAt,
      scheduleCount: sourceSchedules.length,
    })

    const existing = isSupabaseConfigured()
      ? await fetchAllSchedulesFromDb()
      : readLocalSchedules()
    return finalizeSchedules(await mergeSwimitSchedules(sourceSchedules, existing))
  } catch (error) {
    console.warn("[ScheduleSync] 최신 일정표 요청 실패로 기본 일정표를 사용합니다.", error)
    return syncSwimitSchedules()
  }
}

async function mergeSwimitSchedules(
  siteSchedules: Array<Omit<Schedule, "id" | "createdAt" | "isConfirmed">>,
  existingSchedules: Schedule[] = []
): Promise<Schedule[]> {
  const cancelledExisting = existingSchedules.filter((schedule) =>
    isCancelledSiteSchedule(schedule.date, schedule.venue)
  )

  if (cancelledExisting.length > 0) {
    console.info("[ScheduleSync] 취소된 일정을 DB에서 제거합니다.", {
      count: cancelledExisting.length,
      dates: cancelledExisting.map((schedule) => `${schedule.date} ${schedule.venue}`),
    })

    if (isSupabaseConfigured()) {
      await Promise.all(cancelledExisting.map((schedule) => deleteScheduleFromDb(schedule.id)))
    }
  }

  const upcomingSiteSchedules = filterCancelledSiteSchedules(
    siteSchedules.filter((siteSchedule) => isUpcomingSchedule(siteSchedule.date))
  )
  // 지난 일정도 DB·노션에는 그대로 보존합니다. (화면 표시는 finalizeSchedules에서 숨김 처리)
  const existingActiveSchedules = existingSchedules.filter(
    (schedule) => !isCancelledSiteSchedule(schedule.date, schedule.venue)
  )
  const now = new Date().toISOString()
  let addedCount = 0
  // 실제로 새로 추가되거나 변경된 일정만 모읍니다. (불필요한 DB/노션 쓰기를 막아 로딩 속도 개선)
  const schedules = existingActiveSchedules.map(applyKnownScheduleCorrections)
  const changedSchedules: Schedule[] = schedules.filter(
    (schedule, index) =>
      JSON.stringify(schedule.classes) !== JSON.stringify(existingActiveSchedules[index]?.classes)
  )

  if (changedSchedules.length > 0) {
    console.info("[ScheduleSync] 저장된 일정에 수동 변경 사항을 반영합니다.", {
      count: changedSchedules.length,
      scheduleIds: changedSchedules.map((schedule) => schedule.id),
    })
  }

  upcomingSiteSchedules.forEach((siteSchedule) => {
    const existingIndex = schedules.findIndex((schedule) => isSameSiteSchedule(schedule, siteSchedule))
    if (existingIndex !== -1) {
      const existingSchedule = schedules[existingIndex]
      const nextClasses = mergeSiteClassesIntoExisting(
        existingSchedule.classes,
        siteSchedule.classes,
        siteSchedule.time
      )
      const candidateSchedule = applyKnownScheduleCorrections(normalizeSchedule({
        ...existingSchedule,
        region: siteSchedule.region || existingSchedule.region,
        className: siteSchedule.className,
        time: siteSchedule.time,
        address: siteSchedule.address || existingSchedule.address,
        // Supabase에 저장된 기존 배정(코치명, 확인 상태, 준비물)은 원본 사이트가 덮어쓰지 않습니다.
        classes: nextClasses,
      }))
      const classChanged =
        JSON.stringify(existingSchedule.classes) !== JSON.stringify(candidateSchedule.classes)
      const metaChanged =
        existingSchedule.region !== candidateSchedule.region ||
        existingSchedule.className !== candidateSchedule.className ||
        existingSchedule.time !== candidateSchedule.time ||
        existingSchedule.address !== candidateSchedule.address

      if (!classChanged && !metaChanged) {
        return
      }

      const updatedSchedule = {
        ...candidateSchedule,
        updatedAt: now,
      }

      schedules[existingIndex] = updatedSchedule
      changedSchedules.push(updatedSchedule)

      if (classChanged) {
        addedCount += Math.max(0, siteSchedule.classes.length - existingSchedule.classes.length)
      }
      return
    }

    const newSchedule = applyKnownScheduleCorrections(normalizeSchedule({
      ...siteSchedule,
      id: createId(),
      isConfirmed: false,
      createdAt: now,
    }))
    schedules.push(newSchedule)
    changedSchedules.push(newSchedule)
    addedCount += 1
  })

  console.info("[ScheduleSync] 스윔잇 사이트 일정 동기화가 완료되었습니다.", {
    addedCount,
    changedCount: changedSchedules.length,
    sourceCount: siteSchedules.length,
    upcomingCount: upcomingSiteSchedules.length,
  })

  // 변경된 일정이 있을 때만 저장/동기화합니다. (매 로딩마다 전체를 다시 쓰지 않음)
  if (changedSchedules.length > 0) {
    if (isSupabaseConfigured()) {
      await persistSchedulesInDb(schedules)
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(schedules))
    }

    await Promise.all(changedSchedules.map((schedule) => pushScheduleToNotion(schedule)))
  }

  return schedules
}

async function saveChange(change: ScheduleChange): Promise<void> {
  if (isSupabaseConfigured()) {
    await upsertChangeInDb(change)
    return
  }

  const changes = await getChanges()
  changes.push(change)
  localStorage.setItem(CHANGES_KEY, JSON.stringify(changes))
}

export async function getChanges(): Promise<ScheduleChange[]> {
  if (typeof window === "undefined") return []

  if (isSupabaseConfigured()) {
    return fetchChangesFromDb()
  }

  const data = localStorage.getItem(CHANGES_KEY)
  return data ? JSON.parse(data) : []
}

export async function markChangeNotified(id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    await updateChangeNotifiedInDb(id)
    return
  }

  const changes = await getChanges()
  const index = changes.findIndex((c) => c.id === id)
  if (index !== -1) {
    changes[index].notified = true
    localStorage.setItem(CHANGES_KEY, JSON.stringify(changes))
  }
}
