Feature: Email password recovery
  Members receive a temporary reset link, never their stored password.

  Scenario: Request a password reset email
    Given I have a registered recovery account
    When I request a password reset email
    Then the email contains my username and a password reset link
    And the planner shows a non-identifying recovery confirmation

  Scenario: Change a forgotten password and revoke existing sessions
    Given I have a valid password reset link
    When I set and confirm a new password
    Then I can sign in only with the new password
    And my previous session is signed out

  Scenario: Reject a used password reset link
    Given I have a used password reset link
    When I set and confirm a new password
    Then the planner rejects the unavailable reset link

  Scenario: Reload the reset form before changing the password
    Given I have a valid password reset link
    When I reload the password reset form
    And I set and confirm a new password
    Then I can sign in only with the new password

  Scenario: Reject an expired password reset link
    Given I have an expired password reset link
    When I set and confirm a new password
    Then the planner rejects the unavailable reset link

  Scenario: Reject an invalid password reset link
    Given I open an invalid password reset link
    When I set and confirm a new password
    Then the planner rejects the unavailable reset link

  Scenario: Keep a reset link usable after mismatched confirmation
    Given I have a valid password reset link
    When I submit different password confirmations
    Then the planner explains the mismatch without consuming the link

  Scenario: Report reset email delivery failures
    Given my recovery account has a failing email destination
    When I request a password reset email
    Then the planner reports delivery failure and keeps my email input

  Scenario: Do not reveal whether an email address is registered
    Given I have a registered recovery account
    When I request recovery for registered and unknown email addresses
    Then both responses are identical and only the registered address receives email

  Scenario: Recover a password with public registration disabled
    Given my recovery account uses the closed-registration planner
    When I request a password reset email
    Then the email contains my username and a password reset link
    And public account creation remains hidden
