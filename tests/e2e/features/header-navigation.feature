Feature: Persistent planner header
  The header stays in place and keeps the selected language when navigating between planner pages.

  Scenario Outline: Keep the same header and language between pages
    Given a "<locale>" browser has a team account with saved language "<language>" at <width> pixels
    When I navigate between the profile, events and calendar pages
    Then the same header remains in the same position and language on every page
    And each page keeps the selected team and marks its navigation link

    Examples:
      | locale | language | width |
      | en-US  | nl       | 1440  |
      | nl-NL  | en       | 1440  |
      | en-US  | nl       | 390   |
      | nl-NL  | en       | 390   |

  Scenario: Navigate backward and forward without replacing the header
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    When I navigate between pages using the links and browser history
    Then the same header remains in the same position and language on every page
    And each page keeps the selected team and marks its navigation link

  Scenario: Refresh team data when navigating
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    And an event is added from another session
    When I open the events page using the header
    Then the new event is visible without replacing the header

  Scenario: Keep the current page when navigation cannot load the team
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    And loading team data for navigation fails
    When I open the profile page using the header
    Then the calendar and header remain visible with a navigation error

  Scenario: Retry after browser history navigation fails
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    And I have visited the profile and events pages
    And the next team request during navigation fails
    When I go back to the profile using browser history
    Then I can retry the profile link without replacing the header

  Scenario: Sign in again when the session expires before navigation
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    And the session expires
    When I open the profile page using the header
    Then I can sign in again to the selected team's profile

  Scenario: Ignore a slower earlier page navigation
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    And the first team request during navigation is delayed
    When I choose the profile and then the events page before that request completes
    Then the events page remains selected after the earlier request finishes

  Scenario: Keep typing focus while profile settings finish loading
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    And loading profile settings is delayed
    When I start editing my profile before its settings finish loading
    Then my typed profile name and focus are preserved

  Scenario: Report a profile settings error after clicking the active link
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    And loading profile settings fails after a delay
    When I reopen the active profile link before its settings finish loading
    Then the profile settings error is displayed

  Scenario: Open a planner page in a new tab
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    When I open the profile link in a new tab
    Then the new tab opens the selected team's profile

  Scenario: Navigate between pages using the keyboard
    Given a "en-US" browser has a team account with saved language "nl" at 1440 pixels
    When I activate the events link using the keyboard
    Then keyboard focus moves to the events page
