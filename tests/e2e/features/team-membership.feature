Feature: Team membership and shared personal calendar data
  Members can leave teams, join multiple teams, and choose whether personal data is shared.

  Scenario: Cancel leaving a team
    Given I have a team with another member
    And I open the membership profile
    When I cancel leaving the team
    Then I remain a member of my team

  Scenario Outline: Name the active team in the leave confirmation
    Given I have two teams with shared calendar data
    And I open the membership profile for "<team>"
    When I open the leave confirmation
    Then the leave confirmation names "<team>"
    And both team memberships remain unchanged

    Examples:
      | team    |
      | Product |
      | Support |

  Scenario: Offer team creation under team membership in the profile
    Given I have two teams with shared calendar data
    When I open the membership profile
    Then team creation is under team membership and not in the navigation
    And both team memberships remain unchanged

  Scenario Outline: Reach team creation through the profile from other pages
    Given I have two teams with shared calendar data
    And I open the "<page>" team page
    When I open my profile from team navigation
    Then team creation is under team membership and not in the navigation

    Examples:
      | page     |
      | calendar |
      | events   |

  Scenario: Warn before creating another team from the profile
    Given I have two teams with shared calendar data
    When I open the new team dialog
    Then the dialog warns that a new team will be created
    And both team memberships remain unchanged

  Scenario: Create another team after confirming the warning
    Given I have two teams with shared calendar data
    And I have saved personal calendar data
    When I confirm creating a new team named "Planning"
    Then I am a member of the new team and both previous teams
    And the new team shows my shared personal calendar data

  Scenario: Cancel creating another team
    Given I have two teams with shared calendar data
    And I open the new team dialog
    When I cancel the new team dialog after entering a name
    Then both team memberships remain unchanged

  Scenario: Require a name before creating another team
    Given I have two teams with shared calendar data
    And I open the new team dialog
    When I submit the new team dialog without a name
    Then the new team name is required
    And both team memberships remain unchanged

  Scenario: Prevent duplicate team creation while the request is pending
    Given I have two teams with shared calendar data
    And I open the new team dialog
    When I confirm a new team while its creation request is delayed
    Then I am a member of the new team and both previous teams

  Scenario: Keep the new team name if creation fails
    Given I have two teams with shared calendar data
    And I open the new team dialog
    When creating the new team fails
    Then the new team dialog shows an error and retains the name
    And both team memberships remain unchanged

  Scenario: Keep the existing team creation form for a user without a team
    Given I register a new planner account
    When I open the welcome page
    Then I can create my first team from the welcome form

  Scenario: Show the new team warning in English
    Given I have a team with another member
    And I use the English interface
    And I open the membership profile
    When I open the English new team dialog
    Then the English dialog warns that a new team will be created

  Scenario: Name the active team in the English leave confirmation
    Given I have a team with another member
    And I use the English interface
    And I open the membership profile
    When I open the English leave confirmation
    Then the English leave confirmation names "Product"

  Scenario: Name the team safely in the leave confirmation
    Given I have a team named "Ops <b>QA</b>"
    When I open the leave confirmation
    Then the leave confirmation names "Ops <b>QA</b>"
    And the team name is shown as plain text

  Scenario: Leave and rejoin without losing personal data
    Given I have a team with another member
    And I have saved personal calendar data
    And I open the membership profile
    When I leave the team without deleting my account
    Then my account stays active and access to that team is denied
    And the other member can invite me again
    And I can rejoin with my existing account and recover my calendar data

  Scenario: Recover independent team data after leaving and rejoining
    Given I have two teams with another member in the second team
    And I make the second team's calendar data independent
    And I change a personal calendar day in the second team
    And I open the second membership profile
    When I leave the team without deleting my account
    Then I can rejoin the second team and recover its independent calendar data

  Scenario: Delete an empty team when its last member leaves
    Given I am the only member of a team with an event
    And I have saved personal calendar data
    And I open the membership profile
    When I leave the team without deleting my account
    Then the team and its events no longer exist
    And my account stays active
    And my calendar data is available when I create a new team

  Scenario: Delete my account from all teams
    Given I have two teams and another member in the first team
    And I am signed in on another device
    And I open the membership profile
    When I leave and delete my account with my password
    Then my account and all sessions are deleted
    And the other member still has access to the first team
    And the second team no longer exists

  Scenario: Reject deletion with an incorrect password
    Given I have a team with another member
    And I open the membership profile
    When I attempt account deletion with an incorrect password
    Then the deletion is rejected and I remain a member

  Scenario: Join another team with an existing account
    Given I have a team with another member
    And I have saved personal calendar data
    When I accept an invitation to another team
    Then both teams show the same personal calendar data
    And I can switch between both teams

  Scenario: An invitation cannot be used by a different account
    Given I have a team with another member
    And I have invited an existing account to another team
    When the wrong account attempts to accept the invitation
    Then the invitation is rejected without adding that account
    And the intended account can still accept it

  Scenario: Sign in before accepting an invitation for an existing account
    Given I have a team with another member
    And I have invited an existing account to another team
    And I sign out of my account for the invitation
    When I sign in through the invitation and accept it
    Then I belong to the invited team

  Scenario: Share personal calendar changes by default
    Given I have two teams with shared calendar data
    When I change a personal calendar day in the first team
    Then the second team shows that calendar change

  Scenario: Keep the account display name consistent across teams
    Given I have two teams with shared calendar data
    When I change my account display name in the profile
    Then both teams show the updated display name

  Scenario: Use independent calendar data in one team
    Given I have two teams with shared calendar data
    And I make the second team's calendar data independent
    When I change a personal calendar day in the second team
    Then the first team's calendar data remains unchanged

  Scenario: Choose a team as the basis for sharing again
    Given I have two teams with different personal calendar data
    When I choose the second team as the basis for shared data
    Then both teams show the second team's calendar data

  Scenario: Cancel replacing shared calendar data
    Given I have two teams with different personal calendar data
    When I cancel sharing after choosing the second team as the basis
    Then both teams keep their different calendar data

  Scenario: Reject sharing without confirmation or an eligible basis
    Given I have two teams with different personal calendar data
    When I submit invalid requests to share calendar data
    Then both sharing requests are rejected
    And both teams keep their different calendar data

  Scenario: Reject attempts to leave or delete another account
    Given I have a team with another member
    When the other member attempts to remove my membership and account
    Then my membership and account remain unchanged

  Scenario: Require explicit confirmation in the API
    Given I have a team with another member
    When I submit leave and deletion requests without confirmation
    Then both requests are rejected and my data remains unchanged

  Scenario: Show leave controls in English
    Given I have a team with another member
    And I use the English interface
    When I open the membership profile
    Then the leave controls and confirmation are in English

  Scenario: Update the confirmation language after closing it
    Given I have a team with another member
    And I open the membership profile
    And I cancel leaving the team
    When I change the profile language to English
    Then the leave controls and confirmation are in English
    And the leave confirmation action is in English

  Scenario: Use membership controls on a phone
    Given I have two teams with shared calendar data
    And I use a calendar viewport of 390 pixels
    When I open the membership profile
    Then the team selector and leave confirmation fit the screen

  Scenario Outline: Keep the selected month when switching teams
    Given the planner date is "2026-06-17T12:00:00"
    And I have two teams with shared calendar data
    And I open the "calendar" team page
    And I select the bottom calendar month "<month>"
    When I switch to team "Support"
    Then the calendar month is "<month>" with dates from "<first>" through "<last>"
    And both calendar month selectors show "<month>"
    And both calendar view selectors show "month"

    Examples:
      | month   | first      | last       |
      | 2025-12 | 2025-12-01 | 2026-01-04 |
      | 2027-01 | 2026-12-28 | 2027-01-31 |

  Scenario: Keep the year view when switching teams
    Given the planner date is "2026-06-17T12:00:00"
    And I have two teams with shared calendar data
    And I open the "calendar" team page
    And I select calendar view "year" using "above" controls
    When I switch to team "Support"
    Then the year calendar contains 29 weeks from "2026-06-15" through "2027-01-03"
    And both calendar view selectors show "year"

  Scenario: Keep the current weeks view when switching teams
    Given the planner date is "2026-06-17T12:00:00"
    And I have two teams with shared calendar data
    And I open the "calendar" team page
    When I switch to team "Support"
    Then the first calendar week starts on this Monday
    And the calendar shows six weeks
    And both calendar view selectors show "weeks"

  Scenario: Keep the latest month when switching teams repeatedly
    Given the planner date is "2026-06-17T12:00:00"
    And I have two teams with shared calendar data
    And I open the "calendar" team page
    And I open the calendar month "2026-05"
    When I switch to team "Support"
    And I open the calendar month "2027-01"
    And I switch to team "Product"
    Then the calendar month is "2027-01" with dates from "2026-12-28" through "2027-01-31"
    And both calendar view selectors show "month"

  Scenario: Load the selected team's events in the preserved month
    Given the planner date is "2026-06-17T12:00:00"
    And I have two teams with shared calendar data
    And team "Support" has an event named "Supportdag" on "2026-06-10"
    And I open the "calendar" team page
    And I open the calendar month "2026-06"
    When I switch to team "Support"
    Then the calendar date "2026-06-10" names "Supportdag"
    And both calendar view selectors show "month"

  Scenario: Do not switch teams while the selected month is empty
    Given the planner date is "2026-06-17T12:00:00"
    And I have two teams with shared calendar data
    And I open the "calendar" team page
    And I clear the calendar month
    When I try to switch to team "Support"
    Then I remain on the "Product" calendar with a month validation error

  Scenario: Report an invalid calendar range in a team-switch link
    Given I have two teams with shared calendar data
    When I open a team calendar with an invalid month in the link
    Then the calendar shows the current weeks and a range error

  Scenario Outline: Keep the current non-calendar page when switching teams
    Given I have two teams with shared calendar data
    And I open the "<page>" team page
    When I switch to team "Support"
    Then I remain on the "<page>" team page

    Examples:
      | page    |
      | profile |
      | events  |
