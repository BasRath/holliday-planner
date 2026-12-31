Feature: Personal accounts and compact team planning
  Members sign in to manage their own profile and invite teammates by email.

  Scenario: Require login after signing out
    Given I register a new planner account
    When I create a team named "Product"
    And I sign out
    Then the planner requires login

  Scenario: Sign in again to an existing team
    Given the "Product" team has a member named "Sam"
    And I sign out
    When I sign in with my account
    Then the planner shows the "Product" team

  Scenario: Set up a personal profile away from the calendar
    Given the "Product" team has a member named "Sam"
    When I open My profile
    And I change my display name to "Samuel"
    And I save my profile
    Then my calendar row is named "Samuel"
    And schedule setup is not shown on the calendar page

  Scenario: Invite a teammate by email
    Given the "Product" team has a member named "Sam"
    When I invite a teammate by email
    Then the invitation email is sent from the configured sender

  Scenario: Accept an invitation and restrict changes to personal data
    Given the "Product" team has a member named "Sam"
    And a teammate has a pending email invitation
    When the teammate accepts the emailed invitation
    Then the teammate can see the "Product" team
    And the teammate cannot change Sam's schedule or holidays
    And changing Sam's individual days requires explicit confirmation
    And the invitation cannot be used again

  Scenario: Surface invitation delivery failures
    Given the "Product" team has a member named "Sam"
    When the email service fails to send an invitation
    Then the planner shows an invitation delivery error

  Scenario: Compact weeks start at the current week
    Given the "Product" team has a member named "Sam"
    When I reload the planner
    Then the first calendar week starts on this Monday
    And two calendar weeks fit side by side on a desktop
    And member cells are at most 30 pixels tall

  Scenario: Reject access to another team's planner
    Given the "Product" team has a member named "Sam"
    When another account requests this team's data
    Then access to the team is denied

  Scenario: Reject incorrect credentials and anonymous access
    Given the "Product" team has a member named "Sam"
    When I sign out and submit an incorrect password
    Then login fails without opening the planner
    And anonymous requests cannot read team data

  Scenario: Dutch account forms
    Given I open the signed-out planner
    When I reload the signed-out planner
    Then login and registration are presented in Dutch

  Scenario: Dutch calendar and profile
    Given the "Product" team has a member named "Sam"
    When I reload the planner
    Then calendar navigation and actions are presented in Dutch

  Scenario: Dutch personal profile
    Given the "Product" team has a member named "Sam"
    When I open My profile
    Then profile setup and workdays are presented in Dutch

  Scenario: Dutch connection errors
    Given I open the signed-out planner
    When the connection fails while signing in
    Then the connection error is presented in Dutch

  Scenario: Navigate the redesigned workspace
    Given the "Product" team has a member named "Sam"
    When I reload the planner
    Then the calendar navigation is marked as the current page
    And every week has a readable date-range heading

  Scenario: Navigate to the personal profile
    Given the "Product" team has a member named "Sam"
    When I open My profile
    Then the profile navigation is marked as the current page
    And the profile form can be focused with the keyboard

  Scenario: Use the redesigned workspace on a phone
    Given the "Product" team has a member named "Sam"
    When I view the planner on a phone
    Then the page fits the screen while week tables can scroll
    And the calendar actions remain usable
