Feature: Yearly team events
  Team members manage events on a separate page. Events mark time off without replacing registrations.

  Scenario: Open event management separately from the calendar
    Given the planner date is "2026-06-17T12:00:00"
    And the "Product" team has a member named "Sam"
    When I open the events page
    Then the events page defaults to year "2026"
    And event management is separate from the calendar

  Scenario: Filter events by year
    Given the "Product" team has a member named "Sam"
    And I add the team event "Teamdag" on "2026-06-10"
    And I add the team event "Jaarstart" on "2027-01-12"
    When I select event year "2027"
    Then the event list contains only "Jaarstart"

  Scenario: Sort events by date
    Given the "Product" team has a member named "Sam"
    And I add the team event "Teamdag" on "2026-06-10"
    When I add the team event "Bedrijf gesloten" on "2026-06-05"
    Then the event list is ordered "Bedrijf gesloten, Teamdag"

  Scenario: Retain the sorted event list after reloading
    Given the "Product" team has a member named "Sam"
    And I add the team event "Teamdag" on "2026-06-10"
    And I add the team event "Bedrijf gesloten" on "2026-06-05"
    When I reload the events page
    Then the event list is ordered "Bedrijf gesloten, Teamdag"

  Scenario: Display an event in the calendar
    Given the "Product" team has a member named "Sam"
    And I add the team event "Teamdag" on "2026-06-10"
    When I return to the team calendar
    And I open the calendar month "2026-06"
    Then my day "2026-06-10" shows "Evenement"
    And the calendar date "2026-06-10" names "Teamdag"

  Scenario: Do not repeat events automatically the next year
    Given the "Product" team has a member named "Sam"
    And I add the team event "Teamdag" on "2026-06-10"
    When I return to the team calendar
    And I open the calendar month "2027-06"
    Then my day "2027-06-10" shows ""

  Scenario: Any teammate can add and remove events for the whole team
    Given the "Product" team has a member named "Sam"
    And I set Sam's working days to Monday, Wednesday, and Friday
    And I return to the team calendar
    And I add the team event "Sluitingsdag" on "2026-06-08"
    And I return to the team calendar
    And a teammate has accepted an email invitation
    When the teammate adds the event "Teamdag" on "2026-06-09"
    And the teammate adds the event "Weekendbijeenkomst" on "2026-06-14"
    And the teammate removes the event "Sluitingsdag"
    And I reload the planner
    And I open the calendar month "2026-06"
    Then "2026-06-09" is marked as an event for both members
    And "2026-06-14" is marked as an event for both members
    And my day "2026-06-08" shows ""
    And the calendar date "2026-06-09" names "Teamdag"

  Scenario: Events preserve full-day and half-day registrations
    Given the "Product" team has a member named "Alex"
    When I record Alex as on holiday from "2026-06-08" through "2026-06-08"
    And I edit my calendar day "2026-06-09" to "Werkdag"
    And I edit my calendar day "2026-06-10" to "Verlof" for "Ochtend"
    And I edit my calendar day "2026-06-11" to "Parttime"
    And I edit my calendar day "2026-06-12" to "Studie"
    And I remember the existing team registrations
    And I add the team event "Sluitingsdag" from "2026-06-08" through "2026-06-12"
    And I return to the team calendar
    And I open the calendar month "2026-06"
    Then the existing team registrations are unchanged
    And my day "2026-06-08" shows "Vakantie"
    And my day "2026-06-09" shows ""
    And my day "2026-06-10" shows "Verlof"
    And only the "left" half of my day "2026-06-10" has the "Verlof" color
    And my day "2026-06-11" shows "Parttime"
    And my day "2026-06-12" shows "Studie"
    And the calendar date "2026-06-10" names "Sluitingsdag"

  Scenario: Remove an event from the list
    Given the "Product" team has a member named "Sam"
    And I set Sam's working days to Monday, Wednesday, and Friday
    And I add the team event "Teamdag" on "2026-06-09"
    When I remove the team event "Teamdag"
    And I reload the events page
    Then the event list is empty

  Scenario: Removing an event restores the original day marking
    Given the "Product" team has a member named "Sam"
    And I set Sam's working days to Monday, Wednesday, and Friday
    And I add the team event "Teamdag" on "2026-06-09"
    When I remove the team event "Teamdag"
    And I return to the team calendar
    And I open the calendar month "2026-06"
    Then my day "2026-06-09" shows "Parttime"

  Scenario: Validate events and restrict management to team members
    Given the "Product" team has a member named "Sam"
    When I add the team event "Teamdag" on "2026-06-10"
    Then invalid event requests do not change the event list
    And non-members cannot add or remove team events

  Scenario: Keep public holidays when multiple events share their date
    Given the "Product" team has a member named "Sam"
    When I add the team event "Teamdag" on "2026-04-27"
    And I add the team event "Bedrijf gesloten" on "2026-04-27"
    And I return to the team calendar
    And I open the calendar month "2026-04"
    Then my day "2026-04-27" shows "Feestdag"
    And the calendar date "2026-04-27" names "Koningsdag"
    And the calendar date "2026-04-27" names "Teamdag"
    And the calendar date "2026-04-27" names "Bedrijf gesloten"

  Scenario: Remove only one of two events on the same date
    Given the "Product" team has a member named "Sam"
    And I add the team event "Teamdag" on "2026-04-27"
    And I add the team event "Bedrijf gesloten" on "2026-04-27"
    When I remove the team event "Teamdag"
    Then the event list contains only "Bedrijf gesloten"

  Scenario: Preserve a public holiday after removing all events on its date
    Given the "Product" team has a member named "Sam"
    And I add the team event "Teamdag" on "2026-04-27"
    And I add the team event "Bedrijf gesloten" on "2026-04-27"
    When I remove the team event "Teamdag"
    And I remove the team event "Bedrijf gesloten"
    And I return to the team calendar
    And I open the calendar month "2026-04"
    Then my day "2026-04-27" shows "Feestdag"
    And the calendar date "2026-04-27" names "Koningsdag"

  Scenario: Show creation errors without discarding event inputs
    Given the "Product" team has a member named "Sam"
    And I add the team event "Teamdag" on "2026-06-10"
    When event creation fails
    Then the events page keeps the unsaved event and shows an error

  Scenario: Show removal errors without discarding saved events
    Given the "Product" team has a member named "Sam"
    And I add the team event "Teamdag" on "2026-06-10"
    When event removal fails
    Then the saved event remains in the list with an error

  Scenario: Save a multi-day event in the list
    Given the "Product" team has a member named "Sam"
    When I add the team event "Bedrijf gesloten" from "2026-06-08" through "2026-06-12"
    Then the event "Bedrijf gesloten" lists dates "2026-06-08" and "2026-06-12"

  Scenario: Retain a multi-day event after reloading
    Given the "Product" team has a member named "Sam"
    And I add the team event "Bedrijf gesloten" from "2026-06-08" through "2026-06-12"
    When I reload the events page
    Then the event "Bedrijf gesloten" lists dates "2026-06-08" and "2026-06-12"

  Scenario: Display an inclusive multi-day event in the calendar
    Given the "Product" team has a member named "Sam"
    And I add the team event "Bedrijf gesloten" from "2026-06-08" through "2026-06-12"
    When I return to the team calendar
    And I open the calendar month "2026-06"
    Then the event "Bedrijf gesloten" marks every date from "2026-06-08" through "2026-06-12"
    And the event "Bedrijf gesloten" does not mark "2026-06-07" or "2026-06-13"

  Scenario: Restore all days after removing a multi-day event
    Given the "Product" team has a member named "Sam"
    And I add the team event "Bedrijf gesloten" from "2026-06-08" through "2026-06-12"
    When I remove the team event "Bedrijf gesloten"
    And I return to the team calendar
    And I open the calendar month "2026-06"
    Then my day "2026-06-08" shows ""
    And my day "2026-06-10" shows ""
    And my day "2026-06-12" shows ""

  Scenario: Show a cross-year event in its starting year
    Given the "Product" team has a member named "Sam"
    When I create the cross-year team event "Jaarwisseling" from "2026-12-30" through "2027-01-04" through the API
    Then the event "Jaarwisseling" lists dates "2026-12-30" and "2027-01-04"

  Scenario: Show a cross-year event in its ending year
    Given the "Product" team has a member named "Sam"
    And I create the cross-year team event "Jaarwisseling" from "2026-12-30" through "2027-01-04" through the API
    When I select event year "2027"
    Then the event list contains only "Jaarwisseling"

  Scenario: Exclude an event from years outside its period
    Given the "Product" team has a member named "Sam"
    And I create the cross-year team event "Jaarwisseling" from "2026-12-30" through "2027-01-04" through the API
    When I select event year "2028"
    Then the event list is empty

  Scenario: Display a cross-year event without replacing a public holiday
    Given the "Product" team has a member named "Sam"
    And I create the cross-year team event "Jaarwisseling" from "2026-12-30" through "2027-01-04" through the API
    When I return to the team calendar
    And I open the calendar month "2027-01"
    Then the event "Jaarwisseling" marks every date from "2026-12-30" through "2027-01-04"
    And the event "Jaarwisseling" does not mark "2026-12-29" or "2027-01-05"
    And my day "2027-01-01" shows "Feestdag"

  Scenario: Keep single-date API events compatible
    Given the "Product" team has a member named "Sam"
    When I create an event without an end date through the API
    Then that event defaults to a single day
