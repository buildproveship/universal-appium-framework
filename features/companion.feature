# Test classification: e2e
# Review status: Not Reviewed
# Evidence: synthetic
# Scope: local Companion demo on a prepared simulator or emulator
@companion
Feature: Customer Zero companion
  Scenario: Review a workspace and stop previews
    Given I enter the demo workspace with the simulated passkey
    When I follow the new pin from Pulse
    Then every preview role masks contact data
    When I request clarification and resolve the pin
    Then I can approve and hold the verified release with confirmation
    And Radar requires biometrics before freezing previews
