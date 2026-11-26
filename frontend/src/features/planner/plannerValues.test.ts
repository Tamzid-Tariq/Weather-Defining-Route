import { describe, expect, it } from 'vitest';
import {
  departureChoices,
  nextFullHour,
  parseCargoWeight,
  validateDeparture,
} from './tripDetails';

describe('cargo weight input', () => {
  it.each([
    ['0', 0],
    ['35000', 35000],
    ['35,000', 35000],
    ['100,000', 100000],
    [' 1200 ', 1200],
  ])('accepts %s as whole pounds', (input, expected) => {
    expect(parseCargoWeight(input)).toBe(expected);
  });

  it.each(['', '-1', '100001', '1.5', '1e3', 'Infinity', 'NaN', '1,00', 'abc'])(
    'rejects invalid pounds: %s',
    (input) => expect(parseCargoWeight(input)).toBeNull(),
  );
});

describe('departure timezone resolution', () => {
  it.each([
    ['Asia/Dhaka', '2026-11-26T13:00', '+06:00', '2026-11-26T07:00:00Z'],
    ['Asia/Kathmandu', '2026-11-26T13:00', '+05:45', '2026-11-26T07:15:00Z'],
    ['UTC', '2026-11-26T13:00', '+00:00', '2026-11-26T13:00:00Z'],
  ])('resolves %s with an explicit offset', (zone, local, offset, utc) => {
    const choices = departureChoices(local, zone);
    expect(choices).toHaveLength(1);
    expect(choices[0].offset).toBe(offset);
    expect(choices[0].instantMs).toBe(Date.parse(utc));
    expect(choices[0].iso).toBe(`${local}:00${offset}`);
  });

  it('requires an explicit selection for both occurrences of a repeated hour', () => {
    const local = '2026-11-01T01:30';
    const zone = 'America/New_York';
    const now = new Date('2026-11-01T04:00:00Z');
    expect(departureChoices(local, zone).map((choice) => choice.offset)).toEqual([
      '-04:00',
      '-05:00',
    ]);
    expect(validateDeparture(local, zone, '', now).error).toMatch(/occurs twice/);
    expect(validateDeparture(local, zone, '-04:00', now).departure?.instantMs).toBe(
      Date.parse('2026-11-01T05:30:00Z'),
    );
    expect(validateDeparture(local, zone, '-05:00', now).departure?.instantMs).toBe(
      Date.parse('2026-11-01T06:30:00Z'),
    );
    expect(validateDeparture(local, zone, '+00:00', now).error).toMatch(
      /valid UTC offset/,
    );
  });

  it.each([
    ['America/New_York', '2026-03-08T02:30'],
    ['Australia/Lord_Howe', '2026-10-04T02:15'],
  ])('rejects nonexistent local times in %s', (zone, local) => {
    const result = validateDeparture(local, zone, '', new Date('2026-01-01T00:00Z'));
    expect(result.departure).toBeNull();
    expect(result.error).toMatch(/does not exist/);
  });

  it('resolves a repeated half hour without assuming a one-hour DST change', () => {
    const choices = departureChoices('2026-04-05T01:45', 'Australia/Lord_Howe');
    expect(choices.map((choice) => choice.offset)).toEqual(['+11:00', '+10:30']);
    expect(choices[1].instantMs - choices[0].instantMs).toBe(30 * 60_000);
  });

  it.each(['not a date', '2026-02-30T12:00', '2026-11-26T24:00'])(
    'rejects malformed date %s',
    (local) => {
      const result = validateDeparture(local, 'UTC', '', new Date('2026-11-26T00:00Z'));
      expect(result.departure).toBeNull();
      expect(result.error).toMatch(/valid departure/);
    },
  );
});

describe('departure window and defaults', () => {
  const now = new Date('2026-11-26T06:00:00Z');
  it.each(['2026-11-26T06:00', '2026-11-28T06:00'])('includes boundary %s', (local) => {
    expect(validateDeparture(local, 'UTC', '', now).error).toBeNull();
  });
  it('rejects past departures and more than 48 elapsed hours ahead', () => {
    expect(validateDeparture('2026-11-26T05:59', 'UTC', '', now).error).toMatch(/past/);
    expect(validateDeparture('2026-11-28T06:01', 'UTC', '', now).error).toMatch(
      /48 hours/,
    );
    expect(
      validateDeparture('2026-11-26T06:00', 'UTC', '', new Date(now.getTime() + 1))
        .error,
    ).toMatch(/past/);
  });
  it.each([
    ['2026-11-26T06:00:00Z', 'UTC', '2026-11-26T07:00'],
    ['2026-11-26T23:59:00Z', 'UTC', '2026-11-27T00:00'],
    ['2026-11-26T00:30:00Z', 'Asia/Kathmandu', '2026-11-26T07:00'],
    ['2026-10-03T15:15:00Z', 'Australia/Lord_Howe', '2026-10-04T03:00'],
  ])('defaults to the next real full hour from %s in %s', (instant, zone, local) => {
    expect(nextFullHour(new Date(instant), zone)).toBe(local);
  });
});
