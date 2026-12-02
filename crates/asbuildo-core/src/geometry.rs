#[cfg(test)]
use serde::{Deserialize, Serialize};

pub fn round_tenth_mm(v: f64) -> f64 {
    let r = (v * 10.0).round() / 10.0;
    if r == 0.0 {
        0.0
    } else {
        r
    }
}

#[cfg(test)]
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct TripleStats {
    min_mm: f64,
    max_mm: f64,
    mean_mm: f64,
    median_mm: f64,
    spread_mm: f64,
}

#[cfg(test)]
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct WallSegmentInput {
    length_mm: f64,
    turn_deg: f64,
    turn_right: bool,
}

#[cfg(test)]
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct PolygonClosure {
    delta_x_mm: f64,
    delta_y_mm: f64,
    closure_error_mm: f64,
    area_m2: f64,
    counter_clockwise: bool,
}

#[cfg(test)]
fn snap_zero(v: f64) -> f64 {
    if v.abs() < 1e-10 {
        0.0
    } else {
        v
    }
}

#[cfg(test)]
fn compute_triple_stats(r1: f64, r2: f64, r3: f64) -> Option<TripleStats> {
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

#[cfg(test)]
fn compute_polygon_closure(segments: &[WallSegmentInput]) -> PolygonClosure {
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
