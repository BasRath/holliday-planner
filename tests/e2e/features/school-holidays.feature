Feature: School holiday reference
  School holidays are informational and never add calendar entries.

  Scenario: Show all regions on the calendar without changing availability
    Given a team member has school-holiday reference data for "2027-01-02"
    When I open school holidays on the calendar page
    Then the reference lists all three school-holiday regions
    And the reference explains that schools may use different dates
    And no personal holidays or team events have been added

  Scenario: Keep regional dates aligned in a matrix across school years
    Given a team member has school-holiday reference data for "2027-01-02"
    When I open school holidays on the calendar page
    Then school-holiday dates form a matrix with fixed region columns

  Scenario: Identify a region whose holiday falls outside the displayed period
    Given a team member has school-holiday reference data for "2027-01-02"
    And one regional school holiday falls outside the displayed period
    When I open school holidays on the events page
    Then the missing regional date is identified as outside the period

  Scenario: Remember a preferred region for the calendar
    Given a team member has school-holiday reference data for "2027-01-02"
    And I save school-holiday region "north" in my profile
    When I reopen school holidays on the calendar page
    Then the reference lists only the northern school-holiday region
    And the school-holiday region remains saved after signing in elsewhere
    And the preferred region remains active after switching teams

  Scenario: Always show every region when planning events
    Given a team member has school-holiday reference data for "2027-01-02"
    And I save school-holiday region "north" in my profile
    When I open school holidays on the events page
    Then the reference lists all three school-holiday regions
    And no personal holidays or team events have been added

  Scenario: Explain when the government has not published a school year
    Given a team member has school-holiday reference data for "2027-01-02"
    And the school-holiday source has an unpublished school year
    When I open school holidays on the calendar page
    Then the reference warns that the overview is incomplete

  Scenario: Report a source failure and allow retrying
    Given a team member has school-holiday reference data for "2027-01-02"
    And the school-holiday request fails once
    When I open school holidays on the calendar page
    Then the reference shows an error and can be retried

  Scenario: Show school holidays in English
    Given a team member has school-holiday reference data for "2027-01-02"
    And I save the English language in my profile
    When I open school holidays on the English events page
    Then the school-holiday reference is displayed in English for all regions

  Scenario: Use the school-holiday reference on a phone
    Given a team member has school-holiday reference data for "2027-01-02"
    And the browser has a phone-sized viewport
    When I open event school holidays using the keyboard
    Then the reference lists all three school-holiday regions
    And the school-holiday panel fits the viewport

  Scenario: Protect the reference endpoint and reject invalid region preferences
    Given a team member has school-holiday reference data for "2027-01-02"
    When I submit an invalid school-holiday region
    Then the preference is rejected without changing the account
    And an anonymous browser cannot access school holidays
