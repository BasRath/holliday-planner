Feature: Calendar view options
  Members can view the current weeks, a month, or the remainder of the current year.

  Scenario Outline: Show the remaining year as complete Monday-first weeks
    Given the planner date is "<now>"
    And the "Product" team has a member named "Sam"
    When I select calendar view "year" using "above" controls
    Then the year calendar contains <weeks> weeks from "<first>" through "<last>"
    And both calendar view selectors show "year"

    Examples:
      | now                 | weeks | first      | last       |
      | 2026-06-17T12:00:00  | 29    | 2026-06-15 | 2027-01-03 |
      | 2027-01-01T12:00:00  | 53    | 2026-12-28 | 2028-01-02 |
      | 2026-12-31T12:00:00  | 1     | 2026-12-28 | 2027-01-03 |
      | 2028-02-29T12:00:00  | 44    | 2028-02-28 | 2028-12-31 |

  Scenario Outline: Select the year view below the calendar on desktop and mobile
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I use a calendar viewport of <width> pixels
    When I select calendar view "year" using "below" controls
    Then the year calendar contains 29 weeks from "2026-06-15" through "2027-01-03"
    And both calendar view selectors show "year"

    Examples:
      | width |
      | 1440  |
      | 390   |

  Scenario Outline: Month navigation leaves the year view
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I select calendar view "year" using "above" controls
    When I click calendar navigation "<button>"
    Then the calendar month is "<month>" with dates from "<first>" through "<last>"
    And both calendar view selectors show "month"

    Examples:
      | button         | month   | first      | last       |
      | Volgende maand | 2026-07 | 2026-06-29 | 2026-08-02 |

  Scenario: Choosing a previous month leaves the year view
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I select calendar view "year" using "above" controls
    When I select the bottom calendar month "2026-05"
    Then the calendar month is "2026-05" with dates from "2026-04-27" through "2026-05-31"
    And both calendar view selectors show "month"

  Scenario: Restore six weeks using the view selector
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I select calendar view "year" using "above" controls
    When I select calendar view "weeks" using "below" controls
    Then the first calendar week starts on this Monday
    And the calendar shows six weeks
    And both calendar view selectors show "weeks"

  Scenario: Restore six weeks using the current-weeks button
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I select calendar view "year" using "above" controls
    When I click bottom calendar navigation "Huidige weken"
    Then the first calendar week starts on this Monday
    And the calendar shows six weeks
    And both calendar view selectors show "weeks"

  Scenario: Retain the year view after editing a distant calendar day
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I select calendar view "year" using "above" controls
    When I edit my calendar day "2026-12-28" to "Studie"
    Then my day "2026-12-28" shows "Studie"
    And the year calendar contains 29 weeks from "2026-06-15" through "2027-01-03"
    And both calendar view selectors show "year"

  Scenario: Display events beyond the default six weeks
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And a team event is scheduled on "2026-12-23"
    When I select calendar view "year" using "above" controls
    Then my day "2026-12-23" shows "Evenement"
    And the calendar date "2026-12-23" names "Teamdag"
