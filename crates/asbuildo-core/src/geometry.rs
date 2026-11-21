use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TripleStats {
    pub min_mm: f64,
    pub max_mm: f64,
    pub mean_mm: f64,
    pub median_mm: f64,
    pub spread_mm: f64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WallSegmentInput {
    pub length_mm: f64,
    pub turn_deg: f64,
    pub turn_right: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PolygonClosure {
    pub delta_x_mm: f64,
    pub delta_y_mm: f64,
    pub closure_error_mm: f64,
    pub area_m2: f64,
    pub counter_clockwise: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SlopeStats {
    pub delta_mm: f64,
    pub slope_percent: f64,
    pub slope_permille: f64,
    pub angle_deg: f64,
}

pub fn round_tenth_mm(v: f64) -> f64 {
    let r = (v * 10.0).round() / 10.0;
    if r == 0.0 {
        0.0
    } else {
        r
    }
}

pub fn snap_zero(v: f64) -> f64 {
    if v.abs() < 1e-10 {
        0.0
    } else {
        v
    }
}

pub fn compute_triple_stats(r1: f64, r2: f64, r3: f64) -> Option<TripleStats> {
    if !r1.is_finite() || !r2.is_finite() || !r3.is_finite() {
        return None;
    }
    let mut vals = [r1, r2, r3];
    vals.sort_by(|a, b| a.total_cmp(b));
    let min_mm = round_tenth_mm(vals[0]);
    let median_mm = round_tenth_mm(vals[1]);
    let max_mm = round_tenth_mm(vals[2]);
    let mean_mm = round_tenth_mm((r1 + r2 + r3) / 3.0);
    let spread_mm = round_tenth_mm(max_mm - min_mm);
    Some(TripleStats {
        min_mm,
        max_mm,
        mean_mm,
        median_mm,
        spread_mm,
    })
}

pub fn compute_polygon_closure(segments: &[WallSegmentInput]) -> PolygonClosure {
    let mut x = 0.0_f64;
    let mut y = 0.0_f64;
    let mut heading_deg = 0.0_f64;
    let mut twice_area = 0.0_f64;

    for seg in segments {
        if seg.length_mm.is_finite() && seg.length_mm > 0.0 {
            let rad = heading_deg.to_radians();
            let nx = x + seg.length_mm * snap_zero(rad.cos());
            let ny = y + seg.length_mm * snap_zero(rad.sin());
            twice_area += x * ny - nx * y;
            x = nx;
            y = ny;
        }
        let sign = if seg.turn_right { -1.0 } else { 1.0 };
        if seg.turn_deg.is_finite() {
            heading_deg += sign * seg.turn_deg;
        }
    }

    let closure_error_mm = round_tenth_mm(x.hypot(y));
    let area_m2 = ((twice_area.abs() * 0.5) / 1_000_000.0 * 1000.0).round() / 1000.0;
    PolygonClosure {
        delta_x_mm: round_tenth_mm(x),
        delta_y_mm: round_tenth_mm(y),
        closure_error_mm,
        area_m2,
        counter_clockwise: twice_area >= 0.0,
    }
}

pub fn compute_slope(h1_mm: f64, h2_mm: f64, distance_mm: f64) -> Option<SlopeStats> {
    if !h1_mm.is_finite() || !h2_mm.is_finite() || !distance_mm.is_finite() || distance_mm <= 0.0 {
        return None;
    }
    let delta_mm = round_tenth_mm(h2_mm - h1_mm);
    let ratio = (h2_mm - h1_mm) / distance_mm;
    Some(SlopeStats {
        delta_mm,
        slope_percent: ((ratio * 100.0) * 100.0).round() / 100.0,
        slope_permille: ((ratio * 1000.0) * 100.0).round() / 100.0,
        angle_deg: (ratio.atan().to_degrees() * 100.0).round() / 100.0,
    })
}

pub fn route_is_counter_clockwise(session: &Value) -> bool {
    let Some(seq) = session.get("proSequence").and_then(Value::as_array) else {
        return true;
    };
    let measures = session.get("measures").and_then(Value::as_object);
    let mut segs = Vec::new();
    for item in seq {
        if item.get("kind").and_then(Value::as_str) != Some("wall") {
            continue;
        }
        let mid = item
            .get("lengthMeasureId")
            .and_then(Value::as_str)
            .unwrap_or("");
        let mm = measures
            .and_then(|m| m.get(mid))
            .and_then(|entry| {
                let status = entry.get("status").and_then(Value::as_str).unwrap_or("");
                let na = entry
                    .get("notApplicable")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
                if na || status == "absent" || status == "later" || status == "unmeasured" {
                    None
                } else {
                    entry.get("asBuiltMm").and_then(Value::as_f64)
                }
            })
            .unwrap_or(0.0);
        let turn_deg = item.get("turnDeg").and_then(Value::as_f64).unwrap_or(0.0);
        let turn_right = item.get("turnDirection").and_then(Value::as_str) == Some("right");
        segs.push(WallSegmentInput {
            length_mm: mm,
            turn_deg,
            turn_right,
        });
    }
    compute_polygon_closure(&segs).counter_clockwise
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn triple_stats_and_closure_work_accurately() {
        let stats = compute_triple_stats(3420.0, 3422.0, 3421.0).unwrap();
        assert_eq!(stats.min_mm, 3420.0);
        assert_eq!(stats.median_mm, 3421.0);
        assert_eq!(stats.max_mm, 3422.0);
        assert_eq!(stats.mean_mm, 3421.0);
        assert_eq!(stats.spread_mm, 2.0);

        let rect = [
            WallSegmentInput {
                length_mm: 3421.0,
                turn_deg: 90.0,
                turn_right: false,
            },
            WallSegmentInput {
                length_mm: 2850.0,
                turn_deg: 90.0,
                turn_right: false,
            },
            WallSegmentInput {
                length_mm: 3421.0,
                turn_deg: 90.0,
                turn_right: false,
            },
            WallSegmentInput {
                length_mm: 2849.0,
                turn_deg: 90.0,
                turn_right: false,
            },
        ];
        let closure = compute_polygon_closure(&rect);
        assert!(closure.counter_clockwise);
        assert_eq!(closure.closure_error_mm, 1.0);
        assert!((closure.area_m2 - 9.75).abs() < 0.01);
    }
}
