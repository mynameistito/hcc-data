const offsetFormatter = new Intl.DateTimeFormat("en-NZ", {
  timeZone: "Pacific/Auckland",
  timeZoneName: "longOffset",
});

const datePattern = /^\d{4}-\d{2}-\d{2}$/u;

const localTimePattern =
  /^\d{4}-\d{2}-\d{2}[ T](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?$/u;

const dayMilliseconds = 86_400_000;

export const isDate = (value: string): boolean => {
  const time = Date.parse(value);

  return (
    datePattern.test(value) &&
    Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === value
  );
};

export const shiftDate = (value: string, days: number): string =>
  new Date(Date.parse(value) + days * dayMilliseconds)
    .toISOString()
    .slice(0, 10);

export const localDate = (value: string): string => {
  const date = value.slice(0, 10);

  if (!isDate(date) || (value !== date && !localTimePattern.test(value))) {
    throw new Error("Unsupported warehouse date format");
  }

  return date;
};

// Noon UTC falls after the local transition hour on an NZ clock-change day.
const offsetAfterTransition = (day: string) =>
  offsetFormatter
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .find((part) => part.type === "timeZoneName")?.value;

export const dayDurationMinutes = (date: string): number => {
  const previous = offsetAfterTransition(shiftDate(date, -1));
  const current = offsetAfterTransition(date);
  const daylightOffset = "GMT+13:00";
  const standardOffset = "GMT+12:00";

  if (previous === standardOffset && current === daylightOffset) {
    return 1380;
  }

  if (previous === daylightOffset && current === standardOffset) {
    return 1500;
  }

  return 1440;
};
