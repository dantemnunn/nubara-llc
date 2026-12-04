# HubSpot setup record (Phase 2) — internal, not linked from the site

Portal ID: 247321961 (region na2)

## Contact properties (custom)
| Property label | Internal name | Type | Option values |
|---|---|---|---|
| Inquiry type | inquiry_type | dropdown | free_visibility_check, sales_inquiry, partner_application, visibara_quiz_request |
| How did you hear about us | how_did_you_hear_about_us | dropdown | email, facebook, google, referral, visibara_quiz, other |
| Preferred Contact Method | preferred_contact_method | dropdown | call, text, email |
| City and state | city_and_state | single-line text | — |
| Package Interested in | package_interested_in | dropdown | starter, growth, complete_growth, social_media-content (hyphen, as saved), not_sure |
| Partner network | partner_network | dropdown | works_with_businesses, business_owner, past_client, community_group, other |
| Agreed to partner program rules | agreed_to_partner_program_rules | single checkbox | true, false |
| Visibara Quiz result | visibara_quiz_result | dropdown | google_business_profile, website, directory_listings, ai_search_visibility, social_media_presence, good_shape |

Built-in: firstname, lastname, email, phone, company, website, message, jobtitle (partner 'Business or role').

## Forms
| Form | Form ID | Follow-up email | Workflow |
|---|---|---|---|
| NUBARA – Free Visibility Check (website) | b59f9b50-c8b3-44cd-a084-536caee72258 | NUBARA – Confirmation – Free Visibility Check | OFF (until controlled test) |
| NUBARA – Sales Inquiry (website) | 910b4dbd-b72c-4ad3-9bfe-ed39187cd10f | NUBARA – Confirmation (auto) – Sales Inquiry | OFF (until controlled test) |
| NUBARA – Partner Application (website) | edc19218-4bed-459e-a4ac-62d46c844b76 | NUBARA – Confirmation (auto) – Partner Application | OFF (until controlled test) |
| NUBARA – Visibara Quiz Request (website) | bd1d5502-24a1-41c9-8a3d-bc6a8e1bed82 | NUBARA – Confirmation (auto) – Visibara Quiz Request | OFF (until controlled test) |

| TEST – Free Visibility Check (internal only) | 8394039e-613e-4e82-bfc2-54285051f1ab | NUBARA – Confirmation – Free Visibility Check | OFF |
| TEST – Sales Inquiry (internal only) | a76b1139-86ff-4469-aecc-ecf6ee051067 | NUBARA – Confirmation (auto) – Sales Inquiry | OFF |
| TEST – Partner Application (internal only) | 690b547b-3dbf-408b-b5c9-abca2bd57200 | NUBARA – Confirmation (auto) – Partner Application | OFF |
| TEST – Visibara Quiz Request (internal only) | 19f208b6-6dd2-4801-86a4-e3a992b8c9b2 | NUBARA – Confirmation (auto) – Visibara Quiz Request | OFF |

Form settings: create contact for unknown emails ON, pre-populate OFF, lifecycle Lead, inquiry_type hidden (default free_visibility_check).

## Confirmation emails (unpublished drafts)
- Free Visibility Check: 440612857561
- Sales Inquiry: 440629234382
- Partner Application: 440618856178
- Visibara Quiz Request: 440629234386
| Campaign source | campaign_source | single-line text | utm_source as received |
| Campaign medium | campaign_medium | single-line text | utm_medium as received |
| Campaign name | campaign_name | single-line text | utm_campaign as received |
| Partner referral code | partner_referral_code | single-line text | ?ref= as received, never auto-approved |
| Internal test record | internal_test_record | single-line text | "Yes" on preview/test submissions only |

Quiz form hidden fields: inquiry_type=visibara_quiz_request, how_did_you_hear_about_us=visibara_quiz, visibara_quiz_result (set by site, no default).
