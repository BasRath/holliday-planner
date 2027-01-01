Feature: Shared team holiday planner
  Teams use a shared calendar to coordinate availability, work schedules, and Dutch public holidays.

  Scenario: Create a team with a direct calendar address
    Given I open the holiday planner
    When I create a team named "Product"
    Then the planner shows the "Product" team
    And the address bar identifies the current team

  Scenario: Open the planner's address from another browser
    Given the "Product" team has a member named "Alex"
    When I open the current team address in another browser
    Then the other browser shows the "Product" team and "Alex"

  Scenario Outline: Omit copy-link controls from team pages
    Given the "Product" team has a member named "Sam"
    When I open the "<page>" page from the team calendar
    Then the header has no copy-link controls
    And the address bar identifies the current team

    Examples:
      | page     |
      | calendar |
      | profile  |
      | events   |

  Scenario: Record a team member's holiday
    Given the "Product" team has a member named "Alex"
    When I record Alex as on holiday from "2026-06-08" through "2026-06-12"
    Then Alex's holiday appears on each matching date in the shared planner
    And both calendar month selectors show "2026-06"

  Scenario: Show a member's part-time working days
    Given the "Product" team has a member named "Sam"
    When I set Sam's working days to Monday, Wednesday, and Friday
    Then Sam's schedule shows Monday, Wednesday, and Friday as working days
    And Sam's schedule shows Tuesday and Thursday as non-working days

  Scenario: Display part-time days and empty weekends
    Given the "Product" team has a member named "Sam"
    And I set Sam's working days to Monday, Wednesday, and Friday
    When I open the planner for June 2026
    Then the calendar has a row for Sam
    And Sam's row marks June 9 as a non-working day
    And Sam's June 14 weekend cell is shaded and empty

  Scenario: Distinguish part-time days, public holidays and weekends
    Given the "Product" team has a member named "Sam"
    And I set Sam's working days to Monday, Wednesday, and Friday
    When I open the planner for April 2026
    Then part-time days, public holidays, and weekends have distinct colors

  Scenario: Public holidays take precedence over part-time days
    Given the "Product" team has a member named "Sam"
    And I set Sam's working days to Monday, Wednesday, and Friday
    And I return to the team calendar
    When I open the calendar month "2026-05"
    Then Sam's May 5 public holiday takes precedence over the part-time day off

  Scenario: Show a member's repeating two-week schedule
    Given the "Product" team has a member named "Sam"
    When I enable Sam's two-week schedule
    And I set Sam's Week 1 workdays to Monday and Wednesday
    And I set Sam's Week 2 workdays to Tuesday and Thursday
    And I save Sam's schedule
    Then Sam's schedule shows two distinct week patterns
    And the calendar follows the two-week pattern anchored to this Monday
    And the Week 2 day off remains visible after reloading the planner

  Scenario: Display Dutch public holidays
    Given the "Product" team has been created
    When I open the planner for April 2026
    Then calendar weeks start on Monday
    And the planner marks Koningsdag on April 27, 2026
    And the planner marks Goede Vrijdag on April 3, 2026
    And the planner marks Tweede Paasdag on April 6, 2026

  Scenario Outline: Public holidays are time off for every member
    Given the "Product" team has a member named "Sam"
    And a teammate has accepted an email invitation
    When I reload the planner
    And I open the calendar month "<month>"
    Then "<date>" is marked as a public holiday for both members
    And its public-holiday color differs from an ordinary weekend

    Examples:
      | month   | date       |
      | 2026-04 | 2026-04-27 |
      | 2026-12 | 2026-12-26 |

  Scenario: Recorded holidays keep their own marking on public holidays
    Given the "Product" team has a member named "Alex"
    When I record Alex as on holiday from "2026-04-27" through "2026-04-27"
    Then Alex's April 27 cell still shows the recorded holiday

  Scenario Outline: Browse adjacent calendar months
    Given the "Product" team has a member named "Sam"
    When I open the calendar month "<start>"
    And I click calendar navigation "<button>"
    Then the calendar month is "<month>" with dates from "<first>" through "<last>"

    Examples:
      | start   | button          | month   | first      | last       |
      | 2026-06 | Volgende maand  | 2026-07 | 2026-06-29 | 2026-08-02 |
      | 2026-12 | Volgende maand  | 2027-01 | 2026-12-28 | 2027-01-31 |

  Scenario Outline: Use the month picker to navigate backward
    Given the "Product" team has a member named "Sam"
    And I open the calendar month "<start>"
    When I open the calendar month "<month>"
    Then the calendar month is "<month>" with dates from "<first>" through "<last>"
    And both calendar month selectors show "<month>"

    Examples:
      | start   | month   | first      | last       |
      | 2026-06 | 2026-05 | 2026-04-27 | 2026-05-31 |
      | 2026-01 | 2025-12 | 2025-12-01 | 2026-01-04 |

  Scenario: Default weeks start at the current Monday
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    When I reload the planner
    Then the first calendar week starts on this Monday
    And the calendar shows six weeks

  Scenario: Navigate forward from the default weeks
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    When I click calendar navigation "Volgende maand"
    Then the calendar month is "2026-07" with dates from "2026-06-29" through "2026-08-02"

  Scenario: Navigate forward with the keyboard
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I click calendar navigation "Volgende maand"
    When I activate calendar navigation "Volgende maand" with the keyboard
    Then the calendar month is "2026-08" with dates from "2026-07-27" through "2026-09-06"

  Scenario: Return to the current week
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I open the calendar month "2026-07"
    When I click calendar navigation "Huidige weken"
    Then the first calendar week starts on this Monday
    And the calendar shows six weeks

  Scenario: Explain navigation when the month selector is empty
    Given the "Product" team has a member named "Sam"
    When I open the calendar month ""
    And I click calendar navigation "Volgende maand"
    Then the planner asks me to select a valid calendar month
    And the first calendar week starts on this Monday

  Scenario: Clear the navigation error after selecting a valid month
    Given the "Product" team has a member named "Sam"
    And I open the calendar month ""
    And I click calendar navigation "Volgende maand"
    And I open the calendar month "2026-06"
    When I click calendar navigation "Volgende maand"
    Then the calendar month is "2026-07" with dates from "2026-06-29" through "2026-08-02"
    And the calendar navigation error is cleared

  Scenario Outline: Display navigation above and below the calendar
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    When I use a calendar viewport of <width> pixels
    Then calendar navigation is displayed above and below the weeks

    Examples:
      | width |
      | 1440  |
      | 390   |

  Scenario Outline: Synchronize the bottom month selector
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I use a calendar viewport of <width> pixels
    When I select the bottom calendar month "2026-12"
    Then the calendar month is "2026-12" with dates from "2026-11-30" through "2027-01-03"
    And both calendar month selectors show "2026-12"

    Examples:
      | width |
      | 1440  |
      | 390   |

  Scenario Outline: Navigate adjacent months from below the calendar
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I use a calendar viewport of <width> pixels
    And I select the bottom calendar month "2026-12"
    When I click bottom calendar navigation "<button>"
    Then the calendar month is "<month>" with dates from "<first>" through "<last>"
    And both calendar month selectors show "<month>"

    Examples:
      | width | button         | month   | first      | last       |
      | 1440  | Volgende maand | 2027-01 | 2026-12-28 | 2027-01-31 |
      | 390   | Volgende maand | 2027-01 | 2026-12-28 | 2027-01-31 |

  Scenario Outline: Use the bottom month picker to navigate backward
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I use a calendar viewport of <width> pixels
    And I select the bottom calendar month "2026-12"
    When I select the bottom calendar month "2026-11"
    Then the calendar month is "2026-11" with dates from "2026-10-26" through "2026-12-06"
    And both calendar month selectors show "2026-11"

    Examples:
      | width |
      | 1440  |
      | 390   |

  Scenario Outline: Keep both navigation bars synchronized when switching controls
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I use a calendar viewport of <width> pixels
    And I select the bottom calendar month "2026-12"
    And I click bottom calendar navigation "Volgende maand"
    When I open the calendar month "2026-12"
    Then both calendar month selectors show "2026-12"

    Examples:
      | width |
      | 1440  |
      | 390   |

  Scenario Outline: Return to the current week from the bottom keyboard controls
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    And I use a calendar viewport of <width> pixels
    And I select the bottom calendar month "2026-11"
    When I activate bottom calendar navigation "Huidige weken" with the keyboard
    Then the first calendar week starts on this Monday
    And the calendar shows six weeks
    And both calendar month selectors show "2026-06"

    Examples:
      | width |
      | 1440  |
      | 390   |
