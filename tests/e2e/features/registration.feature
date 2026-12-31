Feature: Configurable account registration
  Public registration can be disabled while existing accounts and valid invitations remain usable.

  Scenario: Hide public account creation when registration is disabled
    Given I open the planner with public registration disabled
    When I reload the signed-out planner
    Then sign-in is available without public account creation

  Scenario: Reject direct public registration when registration is disabled
    Given I open the planner with public registration disabled
    When I submit public registration directly
    Then registration is forbidden and the account cannot sign in

  Scenario: Allow public account creation when registration is enabled
    Given I open the planner with public registration enabled
    When I choose public account creation
    Then the registration form is available

  Scenario: Accept a valid invitation when public registration is disabled
    Given I have a valid invitation for the closed-registration planner
    When I register from that invitation
    Then my invited account belongs to the invited team

  Scenario: Sign in with an existing account when public registration is disabled
    Given an existing account is ready in the closed-registration planner
    When I sign in to the closed-registration planner
    Then I can create a team with my existing account

  Scenario: Reject invalid invitations when public registration is disabled
    Given I open the planner with public registration disabled
    When I submit registration with an invalid invitation
    Then the invitation is rejected and the account cannot sign in
