<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Language strings for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['pluginname'] = 'NexPass';
$string['nexpass:bypass'] = 'Bypass NexPass paywall';
$string['nexpass:manage'] = 'Manage NexPass settings and payments';
$string['messageprovider:expiry_reminder'] = 'Pass expiry reminders';

$string['enablegate'] = 'Enable pass gate for new self-registrations';
$string['enablegate_desc'] = 'When enabled, users who self-register after the cutoff must buy a product pack, platform pass, or course before using gated areas.';

$string['razorpaykeyid'] = 'Razorpay Key ID';
$string['razorpaykeyid_desc'] = 'Public key from the Razorpay dashboard.';
$string['razorpaykeysecret'] = 'Razorpay Key Secret';
$string['razorpaykeysecret_desc'] = 'Secret key from the Razorpay dashboard. Keep private.';
$string['razorpaywebhooksecret'] = 'Razorpay webhook secret';
$string['razorpaywebhooksecret_desc'] = 'Webhook signing secret. Endpoint: /local/nexpass/webhook.php';

$string['currency'] = 'Currency';
$string['currency_desc'] = 'ISO currency code charged via Razorpay (usually INR).';

$string['pricingheading'] = 'Plan pricing';
$string['pricingheading_desc'] = 'Enter actual (list) and discounted (charged) prices. Discount percent is for display; the discounted amount is charged.';

$string['platformheading'] = 'Platform all-access';
$string['platformheading_desc'] = 'Monthly / yearly packs that unlock every Nex product and the site.';
$string['platform_monthlyactual'] = 'Platform monthly actual price';
$string['platform_monthlydiscounted'] = 'Platform monthly discounted price';
$string['platform_monthlypercent'] = 'Platform monthly discount percent';
$string['platform_yearlyactual'] = 'Platform yearly actual price';
$string['platform_yearlydiscounted'] = 'Platform yearly discounted price';
$string['platform_yearlypercent'] = 'Platform yearly discount percent';

$string['codelabheading'] = 'NexCodeLab';
$string['codelabheading_desc'] = 'Includes NexContest, NexPortfolio, and NexResume free for the same duration.';
$string['practiceheading'] = 'NexPractice';
$string['practiceheading_desc'] = 'Includes NexContest, NexPortfolio, and NexResume free for the same duration.';
$string['interviewheading'] = 'NexInterview';
$string['interviewheading_desc'] = 'Includes NexContest, NexPortfolio, and NexResume free for the same duration.';
$string['productpercent_desc'] = 'Display-only percentage. Leave blank to auto-calculate.';

$string['codelab_monthlyactual'] = 'CodeLab monthly actual';
$string['codelab_monthlydiscounted'] = 'CodeLab monthly discounted';
$string['codelab_monthlypercent'] = 'CodeLab monthly percent';
$string['codelab_yearlyactual'] = 'CodeLab yearly actual';
$string['codelab_yearlydiscounted'] = 'CodeLab yearly discounted';
$string['codelab_yearlypercent'] = 'CodeLab yearly percent';

$string['practice_monthlyactual'] = 'Practice monthly actual';
$string['practice_monthlydiscounted'] = 'Practice monthly discounted';
$string['practice_monthlypercent'] = 'Practice monthly percent';
$string['practice_yearlyactual'] = 'Practice yearly actual';
$string['practice_yearlydiscounted'] = 'Practice yearly discounted';
$string['practice_yearlypercent'] = 'Practice yearly percent';

$string['interview_monthlyactual'] = 'Interview monthly actual';
$string['interview_monthlydiscounted'] = 'Interview monthly discounted';
$string['interview_monthlypercent'] = 'Interview monthly percent';
$string['interview_yearlyactual'] = 'Interview yearly actual';
$string['interview_yearlydiscounted'] = 'Interview yearly discounted';
$string['interview_yearlypercent'] = 'Interview yearly percent';

$string['coursesheading'] = 'Individual courses';
$string['coursesheading_desc'] = 'One-time course purchases. Manual enrolment must be available on each course.';
$string['sellablecourseids'] = 'Sellable course IDs';
$string['sellablecourseids_desc'] = 'Comma-separated Moodle course IDs shown on the pricing page (e.g. 12,15,22).';
$string['courseprices'] = 'Course prices (JSON)';
$string['courseprices_desc'] = 'JSON map of course id to price in major units, e.g. {"12":999,"15":1499}. Missing ids use the default price.';
$string['coursedefaultprice'] = 'Default course price';
$string['coursedefaultprice_desc'] = 'Used when a sellable course has no entry in the JSON map.';

// Legacy keys (still referenced as defaults / fallbacks).
$string['monthlyactual'] = 'Monthly actual price';
$string['monthlyactual_desc'] = 'List price shown struck-through (major units, e.g. 999).';
$string['monthlydiscounted'] = 'Monthly discounted price';
$string['monthlydiscounted_desc'] = 'Amount charged for a 30-day pass (major units).';
$string['monthlypercent'] = 'Monthly discount percent';
$string['monthlypercent_desc'] = 'Display-only percentage (e.g. 20). Leave blank to auto-calculate from actual vs discounted.';
$string['yearlyactual'] = 'Yearly actual price';
$string['yearlyactual_desc'] = 'List price shown struck-through (major units, e.g. 9999).';
$string['yearlydiscounted'] = 'Yearly discounted price';
$string['yearlydiscounted_desc'] = 'Amount charged for a 365-day pass (major units).';
$string['yearlypercent'] = 'Yearly discount percent';
$string['yearlypercent_desc'] = 'Display-only percentage (e.g. 30). Leave blank to auto-calculate from actual vs discounted.';

$string['reminderdays'] = 'Reminder days before expiry';
$string['reminderdays_desc'] = 'Comma-separated day offsets for reminder emails (e.g. 7,3,1).';

$string['pricingtitle'] = 'Pricing page title';
$string['pricingtitle_desc'] = 'Headline shown on the pass checkout page.';
$string['pricingsubtitle'] = 'Pricing page subtitle';
$string['pricingsubtitle_desc'] = 'Supporting sentence under the headline.';

$string['pricingpagetitle'] = 'NexPass';
$string['pricingplans'] = 'Pricing';
$string['pricingdefaulttitle'] = 'Pick what you need';
$string['pricingdefaultsubtitle'] = 'Buy all-access, a single product pack, or an individual course. Product packs include Contest, Portfolio, and Resume free.';
$string['choosepass'] = 'Available passes';
$string['choosepasshint'] = 'One-time payment · renew anytime after expiry';
$string['pricingfooter'] = 'Pays once — no auto-renew. You can buy again when it ends.';
$string['successpagesubtitle'] = 'Your access is ready.';
$string['eyebrow'] = 'Access';
$string['billingperiod'] = 'Billing period';
$string['togglemonthly'] = 'Monthly';
$string['toggleyearly'] = 'Yearly';
$string['monthlyplan'] = 'Monthly pass';
$string['yearlyplan'] = 'Yearly pass';
$string['monthlyplanname'] = 'Monthly';
$string['yearlyplanname'] = 'Yearly';
$string['monthlyplandesc'] = 'Good if you want to try the full platform for a month.';
$string['yearlyplandesc'] = 'Same access for longer — usually the calmer choice if you are staying.';
$string['monthlyduration'] = '30 days of access';
$string['yearlyduration'] = '365 days of access';
$string['for30days'] = 'for 30 days';
$string['for365days'] = 'for 365 days';
$string['onetime'] = 'one-time';
$string['courselifetime'] = 'Lifetime access to this course';
$string['permonth'] = '/ Month';
$string['peryear'] = '/ Year';
$string['savelabel'] = 'Save {$a}%';

$string['section_platform'] = 'All-access';
$string['section_platform_sub'] = 'Everything unlocked for the period you choose.';
$string['section_products'] = 'Product packs';
$string['section_products_sub'] = 'Buy CodeLab, Practice, or Interview. Contest, Portfolio, and Resume come free with any of them.';
$string['section_courses'] = 'Individual courses';
$string['section_courses_sub'] = 'One-time purchase — you are enrolled in that course after payment.';

$string['product_platform'] = 'Platform';
$string['product_codelab'] = 'NexCodeLab';
$string['product_practice'] = 'NexPractice';
$string['product_interview'] = 'NexInterview';
$string['product_contest'] = 'NexContest';
$string['product_portfolio'] = 'NexPortfolio';
$string['product_resume'] = 'NexResume';
$string['period_monthly'] = 'Monthly';
$string['period_yearly'] = 'Yearly';
$string['skulabel_product'] = '{$a->product} · {$a->period}';
$string['skulabel_course'] = '{$a}';

$string['productdesc_codelab'] = 'Missions and coding labs.';
$string['productdesc_practice'] = 'Coding problems and practice arena.';
$string['productdesc_interview'] = 'AI interview practice sessions.';
$string['coursedesc'] = 'One-time course enrolment.';

$string['include_courses'] = 'Courses and learning paths';
$string['include_practice'] = 'NexPractice';
$string['include_interview'] = 'NexInterview';
$string['include_codelab'] = 'NexCodeLab';
$string['include_allproducts'] = 'Every Nex product unlocked';
$string['include_yearvalue'] = 'Better per-day rate than monthly';
$string['include_bundle_free'] = 'Includes free with this pack:';
$string['include_contest'] = 'NexContest';
$string['include_portfolio'] = 'NexPortfolio';
$string['include_resume'] = 'NexResume';
$string['include_access_codelab'] = 'Full NexCodeLab access';
$string['include_access_practice'] = 'Full NexPractice access';
$string['include_access_interview'] = 'Full NexInterview access';
$string['include_courseenrol'] = 'Immediate course enrolment';
$string['include_courselifetime'] = 'Lifetime course access (no expiry)';

$string['offpercent'] = '{$a}% off';
$string['buynow'] = 'Continue';
$string['getstarted'] = 'Continue';
$string['continuewithplan'] = 'Continue';
$string['renewnow'] = 'Renew';
$string['needspass'] = 'Your account needs an active product pack, platform pass, or course purchase to continue.';
$string['needproduct'] = 'You need access to {$a}. Pick a pack below (or all-access).';
$string['passexpired'] = 'Your access has expired. Renew a pack to restore it.';
$string['passactiveuntil'] = 'You have active access until {$a}.';
$string['passactivelifetime'] = 'You have lifetime course access.';
$string['paymentsuccess'] = 'Payment successful. Your access is now active.';
$string['paymentfailed'] = 'Payment could not be verified. Please try again or contact support.';
$string['invalidplan'] = 'Invalid plan selected.';
$string['razorpaynotconfigured'] = 'Payments are not configured yet. Please contact the site administrator.';
$string['orderfailed'] = 'Could not create payment order. Please try again.';
$string['verifysuccess'] = 'Access activated';
$string['verifyfailed'] = 'Verification failed';
$string['successpagetitle'] = 'Access activated';
$string['successmessage'] = 'Thanks! Your {$a->plan} is active until {$a->until}.';
$string['successmessage_lifetime'] = 'Thanks! Your {$a->plan} purchase is active with lifetime access.';
$string['successgrants'] = 'Unlocked:';
$string['gotodashboard'] = 'Go to dashboard';
$string['processing'] = 'Processing payment…';
$string['paywithrazorpay'] = 'Secure checkout with Razorpay';

$string['enrolkicker'] = 'Course';
$string['enrolbreadcrumb'] = 'Courses';
$string['enrolgetstarted'] = 'Enroll now';
$string['enrolloginbuy'] = 'Log in to purchase';
$string['enrolcontinue'] = 'Continue learning';
$string['enrolviewplans'] = 'View all plans';
$string['enroldetails'] = 'Course details';
$string['enroldescription'] = 'Description';
$string['enrollearntitle'] = 'What you\'ll learn';
$string['enrolcontenttitle'] = 'Course content';
$string['enrolincludestitle'] = 'This course includes:';
$string['enrolreqtitle'] = 'Requirements';
$string['enrolinstructortitle'] = 'Instructors';
$string['enrolcreatedby'] = 'Created by';
$string['enrolexpandall'] = 'Expand all sections';
$string['enrolcollapseall'] = 'Collapse all sections';
$string['enrolshowmore'] = 'Show more';
$string['enrolshowless'] = 'Show less';
$string['enrolpreview'] = 'Preview this course';
$string['enrolupdated'] = 'Last updated {$a}';
$string['enrolreqdevice'] = 'A computer or tablet with a modern browser';
$string['enrolreqinternet'] = 'Internet connection to stream lessons and submit activities';
$string['enrolincludevideoone'] = '1 video lesson';
$string['enrolincludevideos'] = '{$a} video lessons';
$string['enrolincludearticleone'] = '1 article / reading';
$string['enrolincludearticles'] = '{$a} articles / readings';
$string['enrolincludemcqone'] = '1 quiz / MCQ activity';
$string['enrolincludemcqs'] = '{$a} quizzes / MCQ activities';
$string['enrolincludecodingone'] = '1 coding / assignment activity';
$string['enrolincludecoding'] = '{$a} coding / assignment activities';
$string['enrolincluderesourceone'] = '1 downloadable resource';
$string['enrolincluderesources'] = '{$a} downloadable resources';
$string['enrolincludecertificate'] = 'Certificate of completion';
$string['enrolsectionone'] = '1 section';
$string['enrolsections'] = '{$a} sections';
$string['enrollectureone'] = '1 lecture';
$string['enrollectures'] = '{$a} lectures';
$string['enrolstudentone'] = '1 student';
$string['enrolstudents'] = '{$a} students';
$string['enrolmoresections'] = '{$a} more sections';

$string['task_send_expiry_reminders'] = 'Send NexPass expiry reminder emails';
$string['task_expire_passes'] = 'Mark expired NexPass passes';

$string['remindersubject'] = 'Your NexPass expires in {$a} day(s)';
$string['reminderbody'] = 'Hi {$a->firstname},

Your {$a->plan} access for {$a->sitename} expires on {$a->expires}.

Renew now to keep uninterrupted access:
{$a->renewurl}

Thanks,
{$a->sitename}';

$string['privacy:metadata'] = 'NexPass stores pass, entitlement, and payment records for users who purchase access.';
$string['privacy:metadata:local_nexpass_user'] = 'Flags users who must hold a pass.';
$string['privacy:metadata:local_nexpass_user:userid'] = 'The user ID.';
$string['privacy:metadata:local_nexpass_payment'] = 'Razorpay payment history.';
$string['privacy:metadata:local_nexpass_payment:userid'] = 'The user who paid.';
$string['privacy:metadata:local_nexpass_pass'] = 'Active and expired access passes.';
$string['privacy:metadata:local_nexpass_pass:userid'] = 'The pass holder.';
$string['privacy:metadata:local_nexpass_entitlement'] = 'Per-product entitlements granted after payment.';
$string['privacy:metadata:local_nexpass_entitlement:userid'] = 'The entitlement holder.';
