Feature: Interface language preferences
  The browser language is used by default and members can save English or Dutch in their profile.

  Scenario Outline: Use the browser language on the sign-in page
    Given an anonymous browser uses locale "<locale>"
    When I open the localized planner
    Then the sign-in page uses "<language>" with button "<button>"
    And the brand mark matches the interface language

    Examples:
      | locale | language | button  |
      | nl-NL  | nl       | Inloggen |
      | en-GB  | en       | Sign in |
      | fr-FR  | en       | Sign in |

  Scenario: Use English throughout the calendar and day editor
    Given a browser with locale "en-US" has a team account
    When I open the localized April calendar and a day editor
    Then calendar navigation, holidays and absence options are in English

  Scenario: Manage events in English
    Given a browser with locale "en-US" has a team account
    When I add an event through the English events page
    Then event controls, dates and confirmation are in English

  Scenario: Select the year view in English
    Given a browser with locale "en-US" has a team account
    When I select the English remainder-of-year view
    Then the English calendar view controls are synchronized

  Scenario Outline: Save a language choice in the profile
    Given a browser with locale "<locale>" has a team account
    When I save profile language "<language>"
    Then the profile and calendar use saved language "<language>"
    And the brand mark matches the interface language
    And the language preference survives reloading

    Examples:
      | locale | language |
      | nl-NL  | en       |
      | en-US  | nl       |

  Scenario: Keep a saved language when signing in from another browser
    Given a browser with locale "nl-NL" has a team account
    And the account has saved language "en"
    When I sign in from another browser with locale "nl-NL"
    Then the profile and calendar use saved language "en"

  Scenario: Restore the browser default
    Given a browser with locale "nl-NL" has a team account
    And the account has saved language "en"
    When I save profile language "auto"
    Then the profile and calendar use saved language "nl"
    And the brand mark matches the interface language
    And the stored preference follows the browser

  Scenario: Show English API errors in an English interface
    Given an anonymous browser uses locale "en-US"
    When I submit incorrect credentials in the localized planner
    Then the sign-in error is displayed in English

  Scenario: Keep the previous language when saving fails
    Given a browser with locale "nl-NL" has a team account
    When saving an English profile preference fails
    Then the Dutch interface shows the save error without changing the stored preference
