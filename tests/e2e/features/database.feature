Feature: Database-backed planner storage
  SQLite locally and Turso in production use the same schema without importing local demo data into production.

  Scenario: Preserve concurrent day registrations
    Given the "Product" team has a member named "Sam"
    When I save two different calendar dates concurrently
    And I reload the planner
    And I open the planner for June 2026
    Then my day "2026-06-08" shows "Verlof"
    And my day "2026-06-09" shows "Studie"

  Scenario: Accept an invitation only once under concurrent requests
    Given the "Product" team has a member named "Sam"
    And a teammate has a pending email invitation
    When two accounts accept the same invitation concurrently
    Then exactly one account joins the team
