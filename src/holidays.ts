const calendarYears = new Map<number, Promise<string>>();
const dayMs = 86_400_000;

function getCalendarYear(year: number): Promise<string> {
  const cached = calendarYears.get(year);
  if (cached) return cached;

  const expectedLength = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / dayMs;
  const request = fetch(`/calendar/ru/${year}`, { signal: AbortSignal.timeout(6000) })
    .then(async response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const days = (await response.text()).trim();
      if (days.length !== expectedLength || !/^[01248]+$/.test(days)) {
        throw new Error(`Некорректный календарь на ${year} год`);
      }
      return days;
    })
    .catch(error => {
      calendarYears.delete(year);
      throw error;
    });

  calendarYears.set(year, request);
  return request;
}

export interface HolidayInfo {
  date: string;
  isDayOff: boolean; // выходной или праздник
}

/**
 * Загрузить информацию о выходных/праздниках для диапазона дат
 * Возвращает Map<dateStr, isDayOff>
 */
export async function getDaysInfo(start: Date, end: Date): Promise<Map<string, boolean>> {
  const result = getLocalWeekends(start, end);
  const years = [...new Set([...result.keys()].map(date => Number(date.slice(0, 4))))];
  const responses = await Promise.allSettled(years.map(getCalendarYear));
  const calendars = new Map<number, string>();
  responses.forEach((response, index) => {
    if (response.status === 'fulfilled') {
      calendars.set(years[index], response.value);
    } else {
      console.warn('Не удалось загрузить производственный календарь:', years[index], response.reason);
    }
  });
  for (const date of result.keys()) {
    const year = Number(date.slice(0, 4));
    const days = calendars.get(year);
    if (!days) continue;
    const day = days[(Date.parse(date) - Date.UTC(year, 0, 1)) / dayMs];
    result.set(date, day === '1' || day === '8');
  }
  return result;
}

/**
 * Получить локальные выходные (суббота, воскресенье)
 */
export function getLocalWeekends(start: Date, end: Date): Map<string, boolean> {
  const result = new Map<string, boolean>();
  // Используем UTC для избежания проблем с часовыми поясами
  const cur = new Date(Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()));
  const endUtc = new Date(Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()));
  
  while (cur <= endUtc) {
    const dateStr = cur.toISOString().slice(0, 10);
    const dayOfWeek = cur.getUTCDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    result.set(dateStr, isWeekend);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  
  return result;
}

/**
 * Проверить, является ли дата выходным (суббота/воскресенье)
 */
export function isWeekendLocal(dateStr: string): boolean {
  // Парсим дату в UTC для избежания проблем с часовыми поясами
  const date = new Date(dateStr + 'T00:00:00Z');
  const dayOfWeek = date.getUTCDay();
  return dayOfWeek === 0 || dayOfWeek === 6;
}
