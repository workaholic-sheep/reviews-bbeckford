
// ========================================
// B. BECKFORD LAW FIRM - REVIEW WEBSITE
// Main JavaScript
// ========================================

document.addEventListener("DOMContentLoaded", function () {

    // 1. Get HTML Elements

    const reviewForm = document.getElementById("reviewForm");
    const clientName = document.getElementById("clientName");
    const feedback = document.getElementById("feedback");
    const ratingInput = document.getElementById("rating");
    const ratingText = document.getElementById("ratingText");
    const stars = document.querySelectorAll(".star");
    const characterCount = document.getElementById("characterCount");
    const submitButton = document.getElementById("submitButton");
    const successMessage = document.getElementById("successMessage");
    const errorMessage = document.getElementById("errorMessage");
    const errorText = document.getElementById("errorText");
    const formHint = document.getElementById("formHint");
    const currentYear = document.getElementById("currentYear");

    // 2. Set Current Year

    currentYear.textContent = new Date().getFullYear();

    // 3. Star Rating

    let selectedRating = 0;

    const ratingLabels = {
        1: "Poor",
        2: "Fair",
        3: "Good",
        4: "Very Good",
        5: "Excellent"
    };

    function updateStars(rating) {
        stars.forEach(function (star) {
            const starRating = Number(star.dataset.rating);

            star.classList.toggle("active", starRating <= rating);
            star.setAttribute(
                "aria-pressed",
                starRating === rating ? "true" : "false"
            );
        });

        ratingText.textContent = rating
            ? ratingLabels[rating]
            : "Select your rating";
    }

    stars.forEach(function (star) {
        star.addEventListener("click", function () {
            selectedRating = Number(this.dataset.rating);
            ratingInput.value = selectedRating;

            updateStars(selectedRating);
            validateForm();
        });
    });

    // 4. Feedback Character Counter

    function updateCharacterCount() {
        characterCount.textContent = feedback.value.length;
    }

    feedback.addEventListener("input", function () {
        updateCharacterCount();
        validateForm();
    });

    // 5. Marketing Consent

    function getMarketingConsent() {
        const selectedConsent = document.querySelector(
            'input[name="marketingConsent"]:checked'
        );

        return selectedConsent ? selectedConsent.value : null;
    }

    document.querySelectorAll(
        'input[name="marketingConsent"]'
    ).forEach(function (option) {
        option.addEventListener("change", validateForm);
    });

    // 6. Form Validation

    function validateForm() {
        const nameValid = clientName.value.trim().length > 0;
        const ratingValid = selectedRating >= 1 && selectedRating <= 5;
        const feedbackValid =
            feedback.value.trim().length >= 10 &&
            feedback.value.length <= 1000;

        const consentValid = ["yes", "no"].includes(
            getMarketingConsent()
        );

        submitButton.disabled = !(
            nameValid &&
            ratingValid &&
            feedbackValid &&
            consentValid
        );

        // Tell the visitor what is still missing, so a disabled
        // button never leaves them guessing.
        const missing = [];
        if (!nameValid) missing.push("your name");
        if (!ratingValid) missing.push("a star rating");
        if (!feedbackValid) {
            const remaining = 10 - feedback.value.trim().length;
            missing.push(
                remaining > 0
                    ? "feedback (" + remaining + " more character" +
                      (remaining === 1 ? "" : "s") + ")"
                    : "feedback"
            );
        }
        if (!consentValid) missing.push("a Yes or No answer for marketing permission");

        if (formHint) {
            formHint.textContent = missing.length
                ? "To submit, please add " + listText(missing) + "."
                : "";
        }
    }

    function listText(items) {
        if (items.length === 1) return items[0];
        return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
    }

    clientName.addEventListener("input", validateForm);

    // 7. Form Submission

    const submitButtonLabel = submitButton.textContent.trim();
    let isSubmitting = false;

    function showError(message) {
        errorText.textContent = message;
        errorMessage.hidden = false;
        errorMessage.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    function setSubmitting(submitting) {
        isSubmitting = submitting;
        submitButton.textContent = submitting
            ? "Submitting..."
            : submitButtonLabel;
        reviewForm.setAttribute("aria-busy", submitting ? "true" : "false");

        if (submitting) {
            submitButton.disabled = true;
        } else {
            validateForm();
        }
    }

    // Sends the review to this site's server (server/index.js), which
    // saves it as a new row in the Google Sheet.
    async function sendReview(reviewData) {
        const response = await fetch("/api/reviews", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(reviewData)
        });

        const result = await response.json().catch(function () {
            return { success: false };
        });

        if (!response.ok || !result.success) {
            const error = new Error(result.error || "Submission failed.");
            error.userMessage = result.error;
            throw error;
        }

        return result;
    }

    reviewForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        if (isSubmitting) {
            return;
        }

        errorMessage.hidden = true;
        successMessage.hidden = true;

        // Validate again before proceeding

        validateForm();

        if (submitButton.disabled) {
            showError("Please complete all required fields.");
            return;
        }

        const reviewData = {
            clientName: clientName.value.trim(),
            rating: selectedRating,
            feedback: feedback.value.trim(),
            marketingConsent: getMarketingConsent(),
            website: document.getElementById("website").value
        };

        setSubmitting(true);

        try {
            await sendReview(reviewData);
        } catch (error) {
            console.error("Review submission failed:", error);
            setSubmitting(false);
            showError(
                error.userMessage ||
                "We couldn't submit your review. Please check your connection and try again."
            );
            return;
        }

        setSubmitting(false);

        successMessage.querySelector("p").textContent =
            "Your review has been received and will be reviewed before publication.";

        successMessage.hidden = false;

        reviewForm.reset();

        selectedRating = 0;
        ratingInput.value = "";

        updateStars(0);
        updateCharacterCount();
        validateForm();

        successMessage.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });
    });

    // 8. Initial Setup

    updateStars(0);
    updateCharacterCount();
    validateForm();

});
