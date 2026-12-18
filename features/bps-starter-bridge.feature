# Test classification: e2e
# Review status: Not Reviewed
# Evidence: synthetic
# Scope: Generic BPS Expo Starter bridge journey for deterministic Appium verification.
@bps-starter-bridge
Feature: BPS Expo Starter bridge
  Scenario: Launch, authenticate, guard protected routes, replay offline queue and recover
    Given the starter app opens in locked state
    When an unauthenticated user navigates to a protected route
    Then the protected route guard blocks access
    When the user unlocks the workspace with biometrics
    And compiles and replays the deterministic queue bridge flow
    Then offline replay and conflict retention recover fail-closed
