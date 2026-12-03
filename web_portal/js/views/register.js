// Views register view
Router.register('register', {
  // Render the view
  render() {
    return `
      <div class="auth-page">
        <div class="split-bg">
          <div class="split-bg__top"></div>
          <div class="split-bg__content">
            ${Components.brandHeader({ tagline: "Operator's Registration" })}
            <div class="split-bg__center">
              <div class="auth-card auth-card--register">
                <h1 class="auth-card__title">Register Now</h1>
                <p class="auth-card__subtitle">Create your account to get started.</p>

                ${Components.errorBanner({ id: 'register-error', message: 'Passwords do not match.' })}

                ${Components.button({ id: 'register-google', label: 'Continue with Google', variant: 'google' })}
                ${Components.orDivider()}

                <form id="register-form" novalidate>
                  ${Components.field({ id: 'register-first-name', label: 'First name', placeholder: 'Enter your first name' })}
                  ${Components.field({ id: 'register-last-name', label: 'Last name', placeholder: 'Enter your last name' })}
                  ${Components.field({ id: 'register-email', label: 'Email Address', type: 'email', placeholder: 'Enter your email' })}
                  ${Components.field({ id: 'register-contact', label: 'Contact Number', type: 'tel', placeholder: 'Enter contact number' })}
                  ${Components.field({ id: 'register-company', label: 'Company Name', placeholder: 'Enter the company name' })}
                  ${Components.field({ id: 'register-franchise', label: 'Franchise Number', placeholder: 'Enter franchise number' })}
                  ${proofField('register-proof')}
                  ${Components.field({ id: 'register-password', label: 'Password', type: 'password', placeholder: 'Enter your password', withToggle: true })}
                  ${Components.field({ id: 'register-repeat-password', label: 'Repeat Password', type: 'password', placeholder: 'Enter your repeat password', withToggle: true })}
                  ${Consent.checkbox('register-consent')}

                  ${Components.button({ id: 'register-submit', label: 'Register', variant: 'primary', type: 'submit' })}
                </form>

                ${Components.bottomLinkRow({ prompt: 'Have an account?', linkText: 'Login', href: '#/login' })}
              </div>
            </div>
          </div>
        </div>
      </div>`;
  },

  // Initialize the page
  init() {
    wirePasswordToggle('register-password');
    wirePasswordToggle('register-repeat-password');

    // Show register error
    function showRegisterError(message) {
      const banner = document.querySelector('#register-error .error-banner__text');
      if (banner) banner.textContent = message;
      showError('register-error');
      document.getElementById('register-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    // Register value
    const value = (id) => document.getElementById(id).value.trim();
    Consent.wire(document.getElementById('register-form'));

    document.getElementById('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      hideError('register-error');

      const firstName = value('register-first-name');
      const lastName = value('register-last-name');
      const proofFile = document.getElementById('register-proof').files[0];
      const email = value('register-email');
      const password = document.getElementById('register-password').value;
      const repeatPassword = document.getElementById('register-repeat-password').value;
      const profile = {
        company_name: value('register-company'),
        franchise_number: value('register-franchise'),
        contact_number: value('register-contact'),
      };

      const problem = validateRegistration({ firstName, lastName, email, password, repeatPassword, profile, proofFile })
        || (document.getElementById('register-consent').checked ? '' : Consent.MESSAGE);
      if (problem) {
        showRegisterError(problem);
        return;
      }

      const submit = document.getElementById('register-submit');
      submit.disabled = true;
      try {
        const result = await AuthModule.registerOperator({
          firstName, lastName, email, password, profile, proofFile, acceptedTerms: true,
        });
        AuthPopup.openVerifyEmail({
          email,
          sentTo: email,
          notice: result?.verification_email_sent === false ? result.message : '',
          onVerified: () => Router.go('login', { registered: '1' }),
        });
      } catch (err) {
        showRegisterError(err.message || 'Registration failed.');
      } finally {
        submit.disabled = false;
      }
    });

    GoogleAuth.attach(document.getElementById('register-google'), {
      onError: (err) => showRegisterError(err.message),
      onCredential: async (idToken) => {
        hideError('register-error');
        try {
          const result = await AuthModule.loginWithGoogle(idToken, {
            role: 'operator',
            email: GoogleAuth.emailFrom(idToken),
          });
          if (result.two_factor_required) {
            AuthPopup.openSignInCode({
              email: result.login_email || GoogleAuth.emailFrom(idToken), sentTo: result.email, rememberMe: false,
            });
            return;
          }
          if (result.role !== 'operator') {
            Session.clear();
            throw new Error(`This Google account is already registered as ${result.role}. Use a different account.`);
          }
          await PortalRedirect.afterLogin(result.role);
        } catch (err) {
          GoogleAuth.forgetAccount();
          showRegisterError(err.message || 'Google sign-up failed.');
        }
      },
    });
  },
});

// Franchise proof field
function proofField(id) {
  return `
    <div class="field-group">
      <label class="field-group__label" for="${id}">Franchise proof (certificate, CPC or company ID)</label>
      <div class="field-group__input-wrap">
        <input class="field-input" id="${id}" name="${id}" type="file" accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf" />
      </div>
      <small class="field-group__hint">One photo or PDF, JPEG, PNG or PDF, up to 5 MB.</small>
    </div>`;
}

// Validate registration
function validateRegistration({ firstName, lastName, email, password, repeatPassword, profile, proofFile }) {
  if (!firstName || !lastName || !email || !profile.contact_number || !profile.company_name || !profile.franchise_number || !password) {
    return 'Please fill in your first and last name, email, contact number, company name, franchise number and password.';
  }
  const nameProblem = NameRule.problem(firstName, lastName);
  if (nameProblem) return nameProblem;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Please enter a valid email address.';
  const contactProblem = OperatorProfileRules.contactProblem(profile.contact_number);
  if (contactProblem) return contactProblem;
  if (profile.company_name.length < 2) return 'Company name must be at least 2 characters.';
  const franchiseProblem = OperatorProfileRules.franchiseProblem(profile.franchise_number);
  if (franchiseProblem) return franchiseProblem;
  const proofProblem = OperatorProfileRules.proofProblem(proofFile);
  if (proofProblem) return proofProblem;
  const passwordProblem = PasswordRule.problem(password);
  if (passwordProblem) return passwordProblem;
  if (password !== repeatPassword) return 'Passwords do not match.';
  return '';
}

const OperatorProfilePopup = {
  // Open register
  open(email) {
    const html = `
      <button type="button" class="modal-close" id="profile-close" aria-label="Close">
        ${Components.icon('close')}
      </button>
      <h1 class="auth-card__title" style="font-size:28px;text-align:left;">Complete your Profile</h1>
      <p class="auth-card__subtitle" style="text-align:left;">A few more details are needed to register as an Operator.</p>

      <div class="google-account-chip">
        <img src="${GOOGLE_LOGO_SRC}" alt="" width="22" height="22" />
        <div class="google-account-chip__text">
          <span>Signed in as</span>
          <strong>${escapeHtml(email)}</strong>
        </div>
        <button type="button" class="link-inline" id="profile-change">Change</button>
      </div>

      <form id="profile-form" novalidate style="text-align:left;">
        ${Components.field({ id: 'profile-company', label: 'Company Name', placeholder: 'Enter your company name' })}
        ${Components.field({ id: 'profile-franchise', label: 'Franchise Number', placeholder: 'Enter your franchise number' })}
        ${Components.field({ id: 'profile-contact', label: 'Contact Number', type: 'tel', placeholder: 'Enter your contact number' })}
        ${proofField('profile-proof')}
        ${Consent.checkbox('profile-consent')}
        ${Components.errorBanner({ id: 'profile-error', message: 'Please complete all fields.' })}
        ${Components.button({ id: 'profile-submit', label: 'Register', variant: 'primary', type: 'submit' })}
      </form>
    `;

    // Cancel register
    const cancel = () => {
      Session.clear();
      GoogleAuth.forgetAccount();
      AuthModal.close();
    };

    // Show profile error
    function showProfileError(message) {
      document.querySelector('#profile-error .error-banner__text').textContent = message;
      showError('profile-error');
    }

    AuthModal.setContent(html, {
      centered: false,
      onMount: () => {
        document.getElementById('profile-close').addEventListener('click', cancel);
        document.getElementById('profile-change').addEventListener('click', cancel);
        Consent.wire(document.getElementById('profile-form'));
        document.getElementById('profile-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const profile = {
            company_name: document.getElementById('profile-company').value.trim(),
            franchise_number: document.getElementById('profile-franchise').value.trim(),
            contact_number: document.getElementById('profile-contact').value.trim(),
          };
          if (!profile.company_name || !profile.franchise_number || !profile.contact_number) {
            showProfileError('Please complete all fields.');
            return;
          }
          if (profile.company_name.length < 2) {
            showProfileError('Company name must be at least 2 characters.');
            return;
          }
          const proofFile = document.getElementById('profile-proof').files[0];
          const formatProblem = OperatorProfileRules.franchiseProblem(profile.franchise_number)
            || OperatorProfileRules.contactProblem(profile.contact_number)
            || OperatorProfileRules.proofProblem(proofFile);
          if (formatProblem) {
            showProfileError(formatProblem);
            return;
          }
          if (!document.getElementById('profile-consent').checked) {
            showProfileError(Consent.MESSAGE);
            return;
          }
          hideError('profile-error');

          const submit = document.getElementById('profile-submit');
          submit.disabled = true;
          try {
            await AuthModule.acceptTerms();
            try {
              await AuthModule.createOperatorProfile(profile);
            } catch (err) {
              if (err.statusCode !== 409) throw err;
            }
            await AuthModule.uploadFranchiseProof(proofFile);
            window.location.href = 'operator/operator.html';
          } catch (err) {
            showProfileError(err.message || 'Registration failed.');
            submit.disabled = false;
          }
        });
      },
    });
  },
};
