package srs

import (
	"errors"
	"fmt"
	"math"
	"sapling/internal/models"
	"sort"
	"strings"
	"time"
)

// ErrInvalidReviewRating is returned when a review rating is not one of again, hard, good, or easy.
var ErrInvalidReviewRating = errors.New("rating must be 'again', 'hard', 'good', or 'easy'")

// ReviewRating represents the four Anki SM-2 answer buttons.
type ReviewRating string

const (
	ReviewRatingAgain ReviewRating = "again"
	ReviewRatingHard  ReviewRating = "hard"
	ReviewRatingGood  ReviewRating = "good"
	ReviewRatingEasy  ReviewRating = "easy"
)

const (
	graduatingIntervalDays = 1.0
	easyIntervalDays       = 4.0
	hardIntervalMultiplier = 1.2
	easyBonusMultiplier    = 1.3
	// LearnAheadWindow keeps short intraday learning steps available immediately in the due queue, matching Anki's 20m default.
	LearnAheadWindow = 20 * time.Minute
)

var (
	learningSteps   = []time.Duration{1 * time.Minute, 10 * time.Minute}
	relearningSteps = []time.Duration{10 * time.Minute}
	allRatings      = []ReviewRating{
		ReviewRatingAgain,
		ReviewRatingHard,
		ReviewRatingGood,
		ReviewRatingEasy,
	}
)

// ScheduleResult captures the updated card state alongside the scheduled delay and display label.
type ScheduleResult struct {
	Item          models.VocabItem `json:"item"`
	Rating        ReviewRating     `json:"rating"`
	Delay         time.Duration    `json:"-"`
	IntervalLabel string           `json:"intervalLabel"`
}

// ParseReviewRating validates and normalizes a rating string.
func ParseReviewRating(raw string) (ReviewRating, bool) {
	switch ReviewRating(strings.ToLower(strings.TrimSpace(raw))) {
	case ReviewRatingAgain:
		return ReviewRatingAgain, true
	case ReviewRatingHard:
		return ReviewRatingHard, true
	case ReviewRatingGood:
		return ReviewRatingGood, true
	case ReviewRatingEasy:
		return ReviewRatingEasy, true
	default:
		return "", false
	}
}

// NextDayStartUTC returns midnight UTC of the calendar day following now.
func NextDayStartUTC(now time.Time) time.Time {
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	return now.Truncate(24 * time.Hour).Add(24 * time.Hour)
}

// IsBuried reports whether item is currently buried at now.
func IsBuried(item models.VocabItem, now time.Time) bool {
	if item.BuriedUntil == nil || item.BuriedUntil.IsZero() {
		return false
	}
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	return item.BuriedUntil.After(now)
}

// ClassifyCardCategory resolves an item into one of Anki's seven learning/maturity categories.
func ClassifyCardCategory(item models.VocabItem, now time.Time) string {
	if item.Suspended {
		return models.CardCategorySuspended
	}
	if IsBuried(item, now) {
		return models.CardCategoryBuried
	}

	state := strings.ToLower(strings.TrimSpace(item.CardState))
	switch state {
	case models.CardStateLearning:
		return models.CardCategoryLearning
	case models.CardStateRelearning:
		return models.CardCategoryRelearning
	case models.CardStateReview:
		if item.IntervalDays >= models.MatureIntervalDays {
			return models.CardCategoryMature
		}
		return models.CardCategoryYoung
	default:
		return models.CardCategoryNew
	}
}

// IsDue reports whether item should appear in a due-card study queue at now.
func IsDue(item models.VocabItem, now time.Time) bool {
	if item.Suspended || IsBuried(item, now) {
		return false
	}
	if item.CardState == "" || item.CardState == models.CardStateNew {
		return true
	}
	if item.DueAt == nil || item.DueAt.IsZero() {
		return true
	}
	cutoff := now.UTC()
	if item.CardState == models.CardStateLearning || item.CardState == models.CardStateRelearning {
		cutoff = cutoff.Add(LearnAheadWindow)
	}
	return !item.DueAt.After(cutoff)
}

// CategoryCounts breaks down a collection of cards across all seven Anki card categories.
type CategoryCounts struct {
	New        int `json:"new"`
	Learning   int `json:"learning"`
	Relearning int `json:"relearning"`
	Young      int `json:"young"`
	Mature     int `json:"mature"`
	Suspended  int `json:"suspended"`
	Buried     int `json:"buried"`
	Total      int `json:"total"`
}

// CountCategories tallies items across new, learning, relearning, young, mature, suspended, and buried.
func CountCategories(items []models.VocabItem, now time.Time) CategoryCounts {
	var counts CategoryCounts
	for _, item := range items {
		switch ClassifyCardCategory(item, now) {
		case models.CardCategoryNew:
			counts.New++
		case models.CardCategoryLearning:
			counts.Learning++
		case models.CardCategoryRelearning:
			counts.Relearning++
		case models.CardCategoryYoung:
			counts.Young++
		case models.CardCategoryMature:
			counts.Mature++
		case models.CardCategorySuspended:
			counts.Suspended++
		case models.CardCategoryBuried:
			counts.Buried++
		}
	}
	counts.Total = len(items)
	return counts
}

// DueQueueCounts summarizes how many cards are due across Anki's New, Learning, and Review queues.
type DueQueueCounts struct {
	New      int `json:"new"`
	Learning int `json:"learning"`
	Review   int `json:"review"`
	TotalDue int `json:"totalDue"`
}

// CountDueQueue counts due cards across New, Learning (learning/relearning), and Review buckets at now.
func CountDueQueue(items []models.VocabItem, now time.Time) DueQueueCounts {
	var counts DueQueueCounts
	for _, item := range items {
		if !IsDue(item, now) {
			continue
		}
		switch item.CardState {
		case "", models.CardStateNew:
			counts.New++
		case models.CardStateLearning, models.CardStateRelearning:
			counts.Learning++
		case models.CardStateReview:
			counts.Review++
		}
	}
	counts.TotalDue = counts.New + counts.Learning + counts.Review
	return counts
}

// SortDueQueue orders due items in Anki priority: learning/relearning -> overdue review -> new cards.
func SortDueQueue(items []models.VocabItem) {
	priority := func(state string) int {
		switch state {
		case models.CardStateLearning, models.CardStateRelearning:
			return 0
		case models.CardStateReview:
			return 1
		default:
			return 2
		}
	}

	sort.Slice(items, func(i, j int) bool {
		pi, pj := priority(items[i].CardState), priority(items[j].CardState)
		if pi != pj {
			return pi < pj
		}
		if pi < 2 {
			di, dj := items[i].DueAt, items[j].DueAt
			if di != nil && dj != nil && !di.Equal(*dj) {
				return di.Before(*dj)
			}
		}
		if !items[i].CreatedAt.Equal(items[j].CreatedAt) {
			return items[i].CreatedAt.Before(items[j].CreatedAt)
		}
		return items[i].ID < items[j].ID
	})
}

// PreviewAllRatings computes the resulting schedule for all four SM-2 ratings without mutating item.
func PreviewAllRatings(item models.VocabItem, now time.Time) ([]ScheduleResult, error) {
	previews := make([]ScheduleResult, 0, len(allRatings))
	for _, rating := range allRatings {
		res, err := ApplyReview(item, rating, now)
		if err != nil {
			return nil, err
		}
		previews = append(previews, res)
	}
	return previews, nil
}

// ApplyReview schedules the next review for item using classic Anki SM-2 rules.
func ApplyReview(item models.VocabItem, rating ReviewRating, now time.Time) (ScheduleResult, error) {
	parsedRating, ok := ParseReviewRating(string(rating))
	if !ok {
		return ScheduleResult{}, ErrInvalidReviewRating
	}

	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}

	normalizeForScheduling(&item)

	var delay time.Duration
	switch item.CardState {
	case models.CardStateReview:
		delay = scheduleReviewCard(&item, parsedRating)
	case models.CardStateRelearning:
		delay = scheduleRelearningCard(&item, parsedRating)
	default:
		delay = scheduleLearningCard(&item, parsedRating)
	}

	item.Reps++
	reviewedAt := now
	dueAt := now.Add(delay)
	item.LastReviewedAt = &reviewedAt
	item.DueAt = &dueAt
	item.BuriedUntil = nil
	item.UpdatedAt = now

	return ScheduleResult{
		Item:          item,
		Rating:        parsedRating,
		Delay:         delay,
		IntervalLabel: FormatInterval(delay),
	}, nil
}

func scheduleLearningCard(item *models.VocabItem, rating ReviewRating) time.Duration {
	if item.CardState == models.CardStateNew {
		item.StepIndex = 0
	}
	step := clampStep(item.StepIndex, learningSteps)

	switch rating {
	case ReviewRatingAgain:
		item.CardState = models.CardStateLearning
		item.StepIndex = 0
		item.IntervalDays = 0
		item.Status = models.VocabStatusLearning
		return learningSteps[0]
	case ReviewRatingHard:
		item.CardState = models.CardStateLearning
		item.IntervalDays = 0
		item.Status = models.VocabStatusLearning
		if step == 0 && len(learningSteps) > 1 {
			return (learningSteps[0] + learningSteps[1]) / 2
		}
		return learningSteps[step]
	case ReviewRatingGood:
		nextStep := step + 1
		if nextStep < len(learningSteps) {
			item.CardState = models.CardStateLearning
			item.StepIndex = nextStep
			item.IntervalDays = 0
			item.Status = models.VocabStatusLearning
			return learningSteps[nextStep]
		}
		item.CardState = models.CardStateReview
		item.StepIndex = 0
		item.IntervalDays = graduatingIntervalDays
		item.Status = models.VocabStatusKnown
		return daysToDuration(graduatingIntervalDays)
	case ReviewRatingEasy:
		item.CardState = models.CardStateReview
		item.StepIndex = 0
		item.IntervalDays = easyIntervalDays
		item.Status = models.VocabStatusKnown
		return daysToDuration(easyIntervalDays)
	default:
		return learningSteps[0]
	}
}

func scheduleReviewCard(item *models.VocabItem, rating ReviewRating) time.Duration {
	ivl := math.Max(1, item.IntervalDays)
	ease := math.Max(models.MinEaseFactor, item.EaseFactor)

	hardDays := math.Round(ivl * hardIntervalMultiplier)
	if hardDays < 1 {
		hardDays = 1
	} else if ivl > 1 && hardDays <= ivl {
		hardDays = ivl + 1
	}

	goodDays := math.Max(hardDays+1, math.Round(ivl*ease))
	easyDays := math.Max(goodDays+1, math.Round(ivl*ease*easyBonusMultiplier))

	switch rating {
	case ReviewRatingAgain:
		item.Lapses++
		item.EaseFactor = clampEase(ease - 0.20)
		item.CardState = models.CardStateRelearning
		item.StepIndex = 0
		item.IntervalDays = 1
		item.Status = models.VocabStatusLearning
		return relearningSteps[0]
	case ReviewRatingHard:
		item.EaseFactor = clampEase(ease - 0.15)
		item.CardState = models.CardStateReview
		item.StepIndex = 0
		item.IntervalDays = hardDays
		item.Status = models.VocabStatusKnown
		return daysToDuration(hardDays)
	case ReviewRatingGood:
		item.EaseFactor = clampEase(ease)
		item.CardState = models.CardStateReview
		item.StepIndex = 0
		item.IntervalDays = goodDays
		item.Status = models.VocabStatusKnown
		return daysToDuration(goodDays)
	case ReviewRatingEasy:
		item.EaseFactor = clampEase(ease + 0.15)
		item.CardState = models.CardStateReview
		item.StepIndex = 0
		item.IntervalDays = easyDays
		item.Status = models.VocabStatusKnown
		return daysToDuration(easyDays)
	default:
		return daysToDuration(goodDays)
	}
}

func scheduleRelearningCard(item *models.VocabItem, rating ReviewRating) time.Duration {
	step := clampStep(item.StepIndex, relearningSteps)
	postIvl := math.Max(1, item.IntervalDays)

	switch rating {
	case ReviewRatingAgain:
		item.CardState = models.CardStateRelearning
		item.StepIndex = 0
		item.Status = models.VocabStatusLearning
		return relearningSteps[0]
	case ReviewRatingHard:
		item.CardState = models.CardStateRelearning
		item.Status = models.VocabStatusLearning
		return relearningSteps[step]
	case ReviewRatingGood:
		nextStep := step + 1
		if nextStep < len(relearningSteps) {
			item.CardState = models.CardStateRelearning
			item.StepIndex = nextStep
			item.Status = models.VocabStatusLearning
			return relearningSteps[nextStep]
		}
		item.CardState = models.CardStateReview
		item.StepIndex = 0
		item.IntervalDays = postIvl
		item.Status = models.VocabStatusKnown
		return daysToDuration(postIvl)
	case ReviewRatingEasy:
		item.CardState = models.CardStateReview
		item.StepIndex = 0
		item.IntervalDays = postIvl + 1
		item.Status = models.VocabStatusKnown
		return daysToDuration(postIvl + 1)
	default:
		return relearningSteps[0]
	}
}

func normalizeForScheduling(item *models.VocabItem) {
	item.CardState = strings.ToLower(strings.TrimSpace(item.CardState))
	if !models.IsValidCardState(item.CardState) {
		switch strings.ToLower(strings.TrimSpace(item.Status)) {
		case models.VocabStatusKnown:
			item.CardState = models.CardStateReview
			if item.IntervalDays <= 0 {
				item.IntervalDays = 1
			}
		case models.VocabStatusLearning:
			item.CardState = models.CardStateLearning
		default:
			item.CardState = models.CardStateNew
		}
	}
	if item.EaseFactor <= 0 {
		item.EaseFactor = models.DefaultEaseFactor
	} else {
		item.EaseFactor = clampEase(item.EaseFactor)
	}
	if item.IntervalDays < 0 {
		item.IntervalDays = 0
	}
	if item.Reps < 0 {
		item.Reps = 0
	}
	if item.Lapses < 0 {
		item.Lapses = 0
	}
	if item.StepIndex < 0 {
		item.StepIndex = 0
	}
}

func clampStep(step int, steps []time.Duration) int {
	if step < 0 {
		return 0
	}
	if step >= len(steps) {
		return len(steps) - 1
	}
	return step
}

func clampEase(ease float64) float64 {
	rounded := math.Round(ease*100) / 100
	if rounded < models.MinEaseFactor {
		return models.MinEaseFactor
	}
	return rounded
}

func daysToDuration(days float64) time.Duration {
	return time.Duration(math.Round(days*24)) * time.Hour
}

// FormatInterval renders a scheduling delay like Anki button labels (e.g. 1m, 6m, 10m, 1d, 1.2mo, 1.5y).
func FormatInterval(d time.Duration) string {
	if d < time.Minute {
		return "<1m"
	}
	if d < time.Hour {
		return fmt.Sprintf("%dm", int(math.Round(d.Minutes())))
	}
	if d < 24*time.Hour {
		return fmt.Sprintf("%dh", int(math.Round(d.Hours())))
	}
	days := d.Hours() / 24
	if days < 30 {
		return fmt.Sprintf("%dd", int(math.Round(days)))
	}
	if days < 365 {
		months := math.Round((days/30)*10) / 10
		if months == math.Trunc(months) {
			return fmt.Sprintf("%.0fmo", months)
		}
		return fmt.Sprintf("%.1fmo", months)
	}
	years := math.Round((days/365)*10) / 10
	if years == math.Trunc(years) {
		return fmt.Sprintf("%.0fy", years)
	}
	return fmt.Sprintf("%.1fy", years)
}
