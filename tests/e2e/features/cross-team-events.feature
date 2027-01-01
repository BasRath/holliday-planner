Feature: Personal event indicators across teams
  Events from another team are shown anonymously for members available in both teams.

  Scenario: Show an anonymous event only for the shared member
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-06-08" through "2026-06-12"
    When Taylor opens the second team's calendar for "2026-06"
    Then Sam has an anonymous event on "2026-06-08"
    And Taylor has no event on "2026-06-08"
    And the original event and team details are not disclosed

  Scenario: Respect availability in both independent calendars
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-06-08" through "2026-06-26"
    And Sam has different availability in the two teams
    When Taylor opens the second team's calendar for "2026-06"
    Then Sam has an anonymous event on "2026-06-08"
    And Sam has no event on "2026-06-09"
    And Sam's day "2026-06-10" shows "Parttime"
    And Sam has an anonymous event in the afternoon on "2026-06-11"
    And Sam has leave in the afternoon and an event in the morning on "2026-06-12"
    And Sam has no event on "2026-06-13"
    And Sam has no event on "2026-06-15"
    And Sam's day "2026-06-16" shows "Vakantie"
    And Sam has no event on "2026-06-17"
    And Sam has an anonymous event on "2026-06-18"
    And Sam has an anonymous event on "2026-06-24"

  Scenario: Respect alternating work schedules in the original team
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-06-08" through "2026-06-19"
    And Sam has an alternating work schedule in the first team
    When Taylor opens the second team's calendar for "2026-06"
    Then Sam has an anonymous event on "2026-06-08"
    And Sam has no event on "2026-06-09"
    And Sam has no event on "2026-06-15"
    And Sam has an anonymous event on "2026-06-16"

  Scenario: Show available dates for an event spanning years
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-12-30" through "2027-01-04"
    When Taylor opens the second team's calendar for "2027-01"
    Then Sam has an anonymous event on "2026-12-31"
    And Sam's day "2027-01-01" shows "Feestdag"
    And Sam has no event on "2027-01-03"
    And Sam has an anonymous event on "2027-01-04"

  Scenario: Combine available halves from separate source teams
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And two source teams have events with complementary half-day absences
    When Taylor opens the second team's calendar for "2026-06"
    Then Sam has an anonymous event on "2026-06-08"

  Scenario: Preserve public holidays unless explicitly marked as working
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-04-27" through "2026-04-28"
    When Taylor opens the second team's calendar for "2026-04"
    Then Sam's day "2026-04-27" shows "Feestdag"
    And Sam has an anonymous event on "2026-04-28"

  Scenario: Show an event on a public holiday explicitly marked as working
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-04-27" through "2026-04-27"
    And Sam marks "2026-04-27" as a working day in both teams
    When Taylor opens the second team's calendar for "2026-04"
    Then Sam has an anonymous event on "2026-04-27"

  Scenario: Translate anonymous event indicators
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-06-08" through "2026-06-12"
    And Taylor uses the English interface for the second team
    When Taylor opens the second team's calendar for "2026-06"
    Then Sam's day "2026-06-08" shows "Event"
    And the original event and team details are not disclosed

  Scenario: Remove the indication when the source event is deleted
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-06-08" through "2026-06-12"
    And Taylor opens the second team's calendar for "2026-06"
    When Sam deletes the first team's event and Taylor reloads the calendar
    Then Sam has no event on "2026-06-08"

  Scenario: Restrict the anonymous indicator endpoint
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-06-08" through "2026-06-12"
    When Taylor requests the second team's anonymous event indicators
    Then the endpoint returns only anonymous dates and periods for the shared member
    And unauthenticated users and nonmembers cannot access the indicators
    And invalid or excessive date ranges are rejected

  Scenario: Report a failure to load anonymous event indicators
    Given Sam belongs to two teams and Taylor belongs only to the second team
    And the first team has a private event from "2026-06-08" through "2026-06-12"
    When the anonymous event request fails while Taylor opens the calendar
    Then the calendar reports the loading error
