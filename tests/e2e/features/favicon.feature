Feature: Planner tab icon
  Scenario: Show the planner icon in browser tabs
    Given a visitor opens the planner
    When the visitor checks the tab icon on each planner page
    Then each page provides a usable SVG icon and PNG fallback
