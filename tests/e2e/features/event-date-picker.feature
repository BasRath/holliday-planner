Feature: Event day and month selectors
  Event dates use native day and month dropdowns with the selected year fixed.

  Scenario Outline: Show the fixed year without preselecting a day or month
    Given the "Product" team has a member named "Sam"
    And I open the events page
    When I select event year "<year>"
    Then both event date pickers show fixed year "<display>"
    And both event dates have no selected day or month

    Examples:
      | year | display |
      | 2028 | 2028    |
      | 4    | 0004    |

  Scenario Outline: Respect Gregorian leap years
    Given the "Product" team has a member named "Sam"
    And I open the events page
    And I select event year "<year>"
    When I choose event month "2" in both date pickers
    Then both event day dropdowns contain exactly <days> days
    And both event date pickers show fixed year "<year>"

    Examples:
      | year | days |
      | 2027 | 28   |
      | 2028 | 29   |
      | 1900 | 28   |
      | 2000 | 29   |
      | 2100 | 28   |
      | 2400 | 29   |

  Scenario: Clear a day that does not exist in the new month
    Given the "Product" team has a member named "Sam"
    And I open the events page
    And I select event year "2028"
    And I choose event date "2028-01-31" for "start"
    When I choose event month "4" for "start"
    Then the start date has no selected day and contains exactly 30 days
    And an incomplete event date cannot be submitted

  Scenario: Reset both dates when the selected year changes
    Given the "Product" team has a member named "Sam"
    And I open the events page
    And I select event year "2028"
    And I choose event date "2028-02-29" for "start"
    When I select event year "2029"
    Then both event date pickers show fixed year "2029"
    And both event dates have no selected day or month

  Scenario Outline: Save a leap-day event on desktop and mobile
    Given the "Product" team has a member named "Sam"
    And I use a calendar viewport of <width> pixels
    When I add the team event "Schrikkeldag" on "2028-02-29"
    Then the event list contains only "Schrikkeldag"
    And both event date pickers show fixed year "2028"
    And both event dates have no selected day or month
    And the event date controls fit the viewport

    Examples:
      | width |
      | 1440  |
      | 390   |

  Scenario: Reject an end date before the start date
    Given the "Product" team has a member named "Sam"
    And I open the events page
    And I select event year "2028"
    And I choose event date "2028-06-10" for "start"
    When I choose event date "2028-06-09" for "end"
    Then the end date reports that it cannot precede the start date
    And no event has been saved

  Scenario: Correct an end date after a validation error
    Given the "Product" team has a member named "Sam"
    And I open the events page
    And I select event year "2028"
    And I choose event date "2028-06-10" for "start"
    And I choose event date "2028-06-09" for "end"
    When I choose event date "2028-06-12" for "end"
    Then the event date controls have no validation errors

  Scenario: Preserve an explicitly chosen end date when the start date changes
    Given the "Product" team has a member named "Sam"
    And I open the events page
    And I select event year "2028"
    And I choose event date "2028-06-10" for "start"
    And I choose event date "2028-06-12" for "end"
    When I choose event date "2028-06-11" for "start"
    Then the event end date remains "2028-06-12"
    And the event date controls have no validation errors

  Scenario: Use localized native dropdowns with the keyboard
    Given a browser with locale "en-US" has a team account
    When I choose an event date using English dropdowns and the keyboard
    Then the English event date controls show the chosen day and month with a fixed year
