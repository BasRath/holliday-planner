Feature: Edit personal calendar days
  Members can override a single date without changing their recurring work schedule.

  Scenario Outline: Save a personal day status
    Given the "Product" team has a member named "Sam"
    When I open the planner for June 2026
    And I edit my calendar day "2026-06-08" to "<status>"
    Then my day "2026-06-08" shows "<label>"

    Examples:
      | status        | label         |
      | Vakantie      | Vakantie      |
      | Verlof        | Verlof        |
      | Studie        | Studie        |
      | Parttime      | Parttime      |
      | Werkdag       |               |

  Scenario Outline: Retain a personal day status after reloading
    Given the "Product" team has a member named "Sam"
    And I open the planner for June 2026
    And I edit my calendar day "2026-06-08" to "<status>"
    When I reload the planner
    And I open the planner for June 2026
    Then my day "2026-06-08" shows "<label>"

    Examples:
      | status   | label    |
      | Vakantie | Vakantie |
      | Verlof   | Verlof   |
      | Studie   | Studie   |
      | Parttime | Parttime |
      | Werkdag  |          |

  Scenario: Change only one part-time day
    Given the "Product" team has a member named "Sam"
    When I set Sam's working days to Monday, Wednesday, and Friday
    And I open the planner for June 2026
    And I edit my calendar day "2026-06-09" to "Werkdag"
    Then my day "2026-06-09" shows ""
    And the next Tuesday remains a part-time day off
    And my recurring work schedule is unchanged

  Scenario: Override a recorded holiday
    Given the "Product" team has a member named "Alex"
    When I record Alex as on holiday from "2026-04-27" through "2026-04-27"
    And I edit my calendar day "2026-04-27" to "Studie"
    Then my day "2026-04-27" shows "Studie"

  Scenario: Restore the original holiday after removing a day override
    Given the "Product" team has a member named "Alex"
    And I record Alex as on holiday from "2026-04-27" through "2026-04-27"
    And I edit my calendar day "2026-04-27" to "Studie"
    When I edit my calendar day "2026-04-27" to "Volgens werkschema en vakanties"
    Then my day "2026-04-27" shows "Vakantie"

  Scenario: Open the editor with the keyboard
    Given the "Product" team has a member named "Sam"
    When I open the planner for June 2026
    And I open my day editor using the keyboard
    Then the Dutch day editor is displayed

  Scenario: Cancel the editor with the keyboard
    Given the "Product" team has a member named "Sam"
    And I open the planner for June 2026
    And I open my day editor using the keyboard
    When I dismiss the editor with Escape
    Then the original day is unchanged

  Scenario: Keep the editor open when saving fails
    Given the "Product" team has a member named "Sam"
    When I open the planner for June 2026
    And the connection fails while saving a calendar day
    Then the day editor shows a Dutch error and keeps the unsaved selection

  Scenario: Warn before editing another member's day
    Given the "Product" team has a member named "Sam"
    And a teammate has accepted an email invitation
    When the teammate opens Sam's day "2026-06-08"
    Then a warning names Sam and blocks saving without confirmation

  Scenario: Confirm editing another member's day
    Given the "Product" team has a member named "Sam"
    And a teammate has accepted an email invitation
    And the teammate opens Sam's day "2026-06-08"
    When the teammate confirms and changes Sam's day to "Verlof"
    Then Sam's day shows the confirmed change

  Scenario: Warn again when reopening another member's day
    Given the "Product" team has a member named "Sam"
    And a teammate has accepted an email invitation
    And the teammate opens Sam's day "2026-06-08"
    And the teammate confirms and changes Sam's day to "Verlof"
    When the teammate opens Sam's day "2026-06-08"
    Then a warning names Sam and blocks saving without confirmation

  Scenario: Confirm a half-day change for another member
    Given the "Product" team has a member named "Sam"
    And a teammate has accepted an email invitation
    And the teammate opens Sam's day "2026-06-08"
    And the teammate confirms and changes Sam's day to "Verlof"
    And the teammate opens Sam's day "2026-06-08"
    When the teammate confirms and changes Sam's day to "Studie" for "Middag"
    Then the right half of Sam's day shows the confirmed study absence

  Scenario: Cancel editing another member's day
    Given the "Product" team has a member named "Sam"
    And a teammate has accepted an email invitation
    When the teammate opens Sam's day "2026-06-08"
    And the teammate cancels the day editor
    Then Sam's day remains unchanged

  Scenario Outline: Save a half-day absence without moving its label
    Given the "Product" team has a member named "Sam"
    When I open the planner for June 2026
    And I edit my calendar day "2026-06-08" to "<status>" for "<period>"
    Then my day "2026-06-08" shows "<status>"
    And only the "<side>" half of my day "2026-06-08" has the "<status>" color

    Examples:
      | status   | period  | side  |
      | Vakantie | Ochtend | left  |
      | Vakantie | Middag  | right |
      | Verlof   | Ochtend | left  |
      | Verlof   | Middag  | right |
      | Studie   | Ochtend | left  |
      | Studie   | Middag  | right |

  Scenario Outline: Retain a half-day absence after reloading
    Given the "Product" team has a member named "Sam"
    And I open the planner for June 2026
    And I edit my calendar day "2026-06-08" to "<status>" for "<period>"
    When I reload the planner
    And I open the planner for June 2026
    Then my day "2026-06-08" shows "<status>"
    And only the "<side>" half of my day "2026-06-08" has the "<status>" color

    Examples:
      | status   | period  | side  |
      | Vakantie | Ochtend | left  |
      | Vakantie | Middag  | right |
      | Verlof   | Ochtend | left  |
      | Verlof   | Middag  | right |
      | Studie   | Ochtend | left  |
      | Studie   | Middag  | right |

  Scenario Outline: Reopen a half-day absence in the editor
    Given the "Product" team has a member named "Sam"
    And I open the planner for June 2026
    And I edit my calendar day "2026-06-08" to "<status>" for "<period>"
    When I reopen my calendar day "2026-06-08"
    Then the day editor retains "<status>" for "<period>"

    Examples:
      | status   | period  |
      | Vakantie | Ochtend |
      | Vakantie | Middag  |
      | Verlof   | Ochtend |
      | Verlof   | Middag  |
      | Studie   | Ochtend |
      | Studie   | Middag  |

  Scenario: Replace a half-day absence with a full day
    Given the "Product" team has a member named "Sam"
    When I open the planner for June 2026
    And I edit my calendar day "2026-06-08" to "Vakantie" for "Ochtend"
    And I edit my calendar day "2026-06-08" to "Verlof" for "Hele dag"
    Then my day "2026-06-08" shows "Verlof"
    And my day "2026-06-08" has a full-day absence color

  Scenario: Remove a half-day absence
    Given the "Product" team has a member named "Sam"
    And I open the planner for June 2026
    And I edit my calendar day "2026-06-08" to "Studie" for "Middag"
    When I edit my calendar day "2026-06-08" to "Volgens werkschema en vakanties"
    Then my day "2026-06-08" shows ""
    And my day "2026-06-08" has no half-day marking

  Scenario: Half-day options are restricted to absences
    Given the "Product" team has a member named "Sam"
    When I open the planner for June 2026
    And I reopen my calendar day "2026-06-08"
    Then half-day options are available only for vacation, leave and study
    And invalid half-day requests are rejected without changing the day

  Scenario: Half-day absences on weekends
    Given the "Product" team has a member named "Sam"
    When I open the planner for June 2026
    And I edit my calendar day "2026-06-14" to "Studie" for "Ochtend"
    Then only the "left" half of my day "2026-06-14" has the "Studie" color

  Scenario: Half-day absences on public holidays
    Given the "Product" team has a member named "Sam"
    When I open the calendar month "2026-04"
    And I edit my calendar day "2026-04-27" to "Vakantie" for "Middag"
    Then only the "right" half of my day "2026-04-27" has the "Vakantie" color

  Scenario: Restore a public holiday after a half-day absence
    Given the "Product" team has a member named "Sam"
    And I open the calendar month "2026-04"
    And I edit my calendar day "2026-04-27" to "Vakantie" for "Middag"
    When I edit my calendar day "2026-04-27" to "Volgens werkschema en vakanties"
    Then my day "2026-04-27" shows "Feestdag"
    And my day "2026-04-27" has no half-day marking
