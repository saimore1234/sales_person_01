// sales_person_target.js - COMPLETE WORKING VERSION

frappe.ui.form.on('Sales Person Target', {
    refresh: function(frm) {
        set_default_financial_year(frm);
        update_newname(frm);
        update_form_intro(frm);
        add_custom_buttons(frm);
        check_previous_year_target(frm);
    },
    
    onload: function(frm) {
        if (frm.is_new()) {
            set_default_financial_year(frm);
            update_newname(frm);
        }
    },
    
    sales_person: function(frm) {
        check_duplicate_entry(frm);
        update_newname(frm);
        load_previous_targets(frm);
    },
    
    custom_financial_year: function(frm) {
        check_duplicate_entry(frm);
        update_newname(frm);
        load_fy_details(frm);
    },
    
    validate: function(frm) {
        update_newname(frm);
        return validate_contribution_total(frm) && 
               validate_target_amounts(frm);
    },
    
    before_save: function(frm) {
        calculate_total_target(frm);
        update_form_intro(frm);
        update_newname(frm);
    }
});

// Child table events
frappe.ui.form.on('Monthly Target Detail', {
    target_amount: function(frm, cdt, cdn) {
        let row = locals[cdt][cdn];
        
        if (row.target_amount < 0) {
            frappe.msgprint(__('Target amount cannot be negative'));
            frappe.model.set_value(cdt, cdn, 'target_amount', 0);
            return;
        }
        
        calculate_total_target(frm);
        update_contribution_from_target(frm);
        validate_contribution_total(frm);
    },
    
    contribution_: function(frm, cdt, cdn) {
        let row = locals[cdt][cdn];
        
        if (row.contribution_ < 0 || row.contribution_ > 100) {
            frappe.msgprint(__('Contribution must be between 0 and 100'));
            frappe.model.set_value(cdt, cdn, 'contribution_', 0);
            return;
        }
        
        update_target_from_contribution(frm, cdt, cdn);
        validate_contribution_total(frm);
        calculate_total_target(frm);
    },
    
    month: function(frm, cdt, cdn) {
        check_duplicate_month(frm, cdt, cdn);
    },
    
    monthly_targets_add: function(frm, cdt, cdn) {
        if (frm.doc.monthly_targets && frm.doc.monthly_targets.length === 1) {
            frappe.model.set_value(cdt, cdn, 'contribution_', 100);
        }
        suggest_next_month(frm, cdt, cdn);
    },
    
    monthly_targets_remove: function(frm) {
        calculate_total_target(frm);
        update_contribution_from_target(frm);
        validate_contribution_total(frm);
    }
});

// ========== NAME MANAGEMENT ==========
function update_newname(frm) {
    let newname = '';
    
    if (frm.doc.sales_person && frm.doc.custom_financial_year) {
        newname = frm.doc.sales_person + '-' + frm.doc.custom_financial_year;
    } else if (frm.doc.sales_person) {
        newname = frm.doc.sales_person;
    } else if (frm.doc.custom_financial_year) {
        newname = frm.doc.custom_financial_year;
    } else {
        newname = 'New-Target';
    }
    
    frm.set_value('__newname', newname);
}

// ========== CORE FUNCTIONS ==========
function set_default_financial_year(frm) {
    if (!frm.doc.custom_financial_year && frm.is_new()) {
        let today = new Date();
        let year = today.getFullYear();
        let month = today.getMonth() + 1;
        
        let fy;
        if (month >= 4) {
            fy = `${year}-${String(year + 1).slice(-2)}`;
        } else {
            fy = `${year - 1}-${String(year).slice(-2)}`;
        }
        
        frm.set_value('custom_financial_year', fy);
        update_newname(frm);
    }
}

function calculate_total_target(frm) {
    let total = 0;
    if (frm.doc.monthly_targets && frm.doc.monthly_targets.length > 0) {
        frm.doc.monthly_targets.forEach(row => {
            total += flt(row.target_amount);
        });
    }
    frm.set_value('total_target', total);
    return total;
}

function update_contribution_from_target(frm) {
    let total = frm.doc.total_target;
    
    if (total > 0 && frm.doc.monthly_targets && frm.doc.monthly_targets.length > 0) {
        frm.doc.monthly_targets.forEach(row => {
            if (row.target_amount) {
                let contribution = (row.target_amount / total) * 100;
                contribution = Math.round(contribution * 100) / 100;
                frappe.model.set_value(row.doctype, row.name, 'contribution_', contribution);
            }
        });
    }
}

function update_target_from_contribution(frm, cdt, cdn) {
    let row = locals[cdt][cdn];
    let total = frm.doc.total_target;
    
    if (row.contribution_ && total > 0) {
        let new_target = (row.contribution_ / 100) * total;
        new_target = Math.round(new_target);
        frappe.model.set_value(cdt, cdn, 'target_amount', new_target);
        calculate_total_target(frm);
    }
}

function validate_contribution_total(frm) {
    if (!frm.doc.monthly_targets || frm.doc.monthly_targets.length === 0) {
        return true;
    }
    
    let total = 0;
    frm.doc.monthly_targets.forEach(row => {
        total += flt(row.contribution_);
    });
    
    if (Math.abs(total - 100) > 0.1) {
        frappe.validated = false;
        frappe.msgprint({
            title: __('Error'),
            indicator: 'red',
            message: __('Total contribution must be 100%. Current total: {0}%', [total.toFixed(2)])
        });
        return false;
    }
    
    return true;
}

function validate_target_amounts(frm) {
    if (!frm.doc.monthly_targets) return true;
    
    let valid = true;
    frm.doc.monthly_targets.forEach(row => {
        if (row.target_amount < 0) {
            valid = false;
            frappe.msgprint(__('Target amount for {0} cannot be negative', [row.month]));
        }
    });
    
    return valid;
}

function check_duplicate_month(frm, cdt, cdn) {
    let row = locals[cdt][cdn];
    if (!row.month) return;
    
    let months = [];
    frm.doc.monthly_targets.forEach(r => {
        if (r.name !== row.name && r.month) {
            months.push(r.month);
        }
    });
    
    if (months.includes(row.month)) {
        frappe.msgprint({
            title: __('Duplicate Month'),
            indicator: 'red',
            message: __('Month {0} is already added', [row.month])
        });
        frappe.model.set_value(cdt, cdn, 'month', null);
    }
}

function check_duplicate_entry(frm) {
    if (frm.doc.sales_person && frm.doc.custom_financial_year && frm.is_new()) {
        frappe.call({
            method: 'frappe.client.get_list',
            args: {
                doctype: 'Sales Person Target',
                filters: {
                    sales_person: frm.doc.sales_person,
                    custom_financial_year: frm.doc.custom_financial_year
                },
                fields: ['name']
            },
            callback: function(r) {
                if (r.message && r.message.length > 0) {
                    frappe.msgprint({
                        title: __('Duplicate Warning'),
                        indicator: 'red',
                        message: __('Target already exists for {0} for Financial Year {1}', 
                            [frm.doc.sales_person, frm.doc.custom_financial_year])
                    });
                }
            }
        });
    }
}

function update_form_intro(frm) {
    if (frm.doc.total_target && frm.doc.total_target > 0) {
        let months_count = frm.doc.monthly_targets ? frm.doc.monthly_targets.length : 0;
        let avg = months_count > 0 ? frm.doc.total_target / months_count : 0;
        
        frm.set_intro(__('Total Target: {0} | Monthly Average: {1} | Months: {2}', 
            [format_currency(frm.doc.total_target), format_currency(avg), months_count]));
    } else {
        frm.set_intro(__('Enter monthly targets to calculate total'));
    }
}

// ========== BUTTON FUNCTIONS ==========
function add_custom_buttons(frm) {
    frm.add_custom_button(__('Distribute Evenly'), function() {
        distribute_evenly(frm);
    }, __('Actions'));
    
    frm.add_custom_button(__('Add All Months'), function() {
        add_all_months(frm);
    }, __('Actions'));
    
    frm.add_custom_button(__('Clear All Targets'), function() {
        clear_all_targets(frm);
    }, __('Actions'));
    
    frm.add_custom_button(__('Copy from Previous FY'), function() {
        copy_from_previous_fy(frm);
    }, __('Actions'));
    
    frm.add_custom_button(__('Show Summary'), function() {
        show_summary(frm);
    }, __('Actions'));
}

// FIXED DISTRIBUTE FUNCTION - Ensures total matches exactly
function distribute_evenly(frm) {
    if (!frm.doc.monthly_targets || frm.doc.monthly_targets.length === 0) {
        frappe.msgprint(__('Please add months first using "Add All Months" button'));
        return;
    }
    
    let month_count = frm.doc.monthly_targets.length;
    
    frappe.prompt([
        {
            fieldname: 'total_target',
            label: __('Total Annual Target'),
            fieldtype: 'Currency',
            reqd: 1,
            default: frm.doc.total_target || 0
        }
    ], (values) => {
        let total = values.total_target;
        
        // Calculate base amount and remainder
        let base_amount = Math.floor(total / month_count);
        let remainder = total - (base_amount * month_count);
        
        // Create array of targets
        let targets = [];
        for (let i = 0; i < month_count; i++) {
            targets.push(base_amount);
        }
        
        // Distribute remainder - add 1 to first 'remainder' months
        for (let i = 0; i < remainder; i++) {
            targets[i] += 1;
        }
        
        // Verify total matches exactly
        let calculated_total = 0;
        for (let i = 0; i < month_count; i++) {
            calculated_total += targets[i];
        }
        
        // If by some chance it doesn't match, adjust the last month
        if (calculated_total !== total) {
            let diff = total - calculated_total;
            targets[month_count - 1] += diff;
        }
        
        // Apply to child table
        frm.doc.monthly_targets.forEach((row, index) => {
            frappe.model.set_value(row.doctype, row.name, 'target_amount', targets[index]);
        });
        
        frm.refresh_field('monthly_targets');
        
        // Calculate total target - should now match exactly
        let new_total = calculate_total_target(frm);
        
        // Update contributions
        update_contribution_from_target(frm);
        
        // Show success message with the exact total
        frappe.show_alert({
            message: __('Targets distributed evenly. Total: {0}', [format_currency(new_total)]),
            indicator: 'green'
        });
        
        // Show warning if totals don't match (for debugging)
        if (new_total !== total) {
            frappe.show_alert({
                message: __('Warning: Expected {0} but got {1}', [format_currency(total), format_currency(new_total)]),
                indicator: 'orange'
            }, 5);
        }
        
    }, __('Set Total Target'), __('Distribute'));
}

function copy_from_previous_fy(frm) {
    if (!frm.doc.sales_person) {
        frappe.msgprint(__('Please select Sales Person first'));
        return;
    }
    
    if (!frm.doc.custom_financial_year) {
        frappe.msgprint(__('Please select Financial Year first'));
        return;
    }
    
    let fy = frm.doc.custom_financial_year;
    let start_year = parseInt(fy.split('-')[0]);
    let prev_fy = `${start_year-1}-${String(start_year).slice(-2)}`;
    
    frappe.call({
        method: 'frappe.client.get_list',
        args: {
            doctype: 'Sales Person Target',
            filters: {
                sales_person: frm.doc.sales_person,
                custom_financial_year: prev_fy
            },
            fields: ['name']
        },
        callback: function(r) {
            if (r.message && r.message.length > 0) {
                frappe.call({
                    method: 'frappe.client.get',
                    args: {
                        doctype: 'Sales Person Target',
                        name: r.message[0].name
                    },
                    callback: function(r) {
                        if (r.message) {
                            let prev_doc = r.message;
                            frm.clear_table('monthly_targets');
                            
                            prev_doc.monthly_targets.forEach(row => {
                                let child = frm.add_child('monthly_targets');
                                child.month = row.month;
                                child.target_amount = row.target_amount;
                                child.contribution_ = row.contribution_;
                            });
                            
                            frm.refresh_field('monthly_targets');
                            calculate_total_target(frm);
                            update_contribution_from_target(frm);
                            update_newname(frm);
                            
                            frappe.msgprint(__('Targets copied from Financial Year {0}', [prev_fy]));
                        }
                    }
                });
            } else {
                frappe.msgprint(__('No target found for Financial Year {0}', [prev_fy]));
            }
        }
    });
}

function add_all_months(frm) {
    if (!frm.doc.monthly_targets) {
        frm.set_value('monthly_targets', []);
    }
    
    let existing_months = (frm.doc.monthly_targets || []).map(row => row.month);
    // Financial Year order: April to March
    let all_months = ['April', 'May', 'June', 'July', 'August', 'September', 
                     'October', 'November', 'December', 'January', 'February', 'March'];
    
    let added_count = 0;
    all_months.forEach(month => {
        if (!existing_months.includes(month)) {
            let child = frm.add_child('monthly_targets');
            child.month = month;
            child.target_amount = 0;
            child.contribution_ = 0;
            added_count++;
        }
    });
    
    if (added_count > 0) {
        frm.refresh_field('monthly_targets');
        calculate_total_target(frm);
        frappe.show_alert({
            message: __('Added {0} months', [added_count]),
            indicator: 'green'
        });
    } else {
        frappe.msgprint(__('All months already added'));
    }
}

function clear_all_targets(frm) {
    frappe.confirm(
        __('Are you sure you want to clear all target amounts?'),
        function() {
            if (frm.doc.monthly_targets) {
                frm.doc.monthly_targets.forEach(row => {
                    frappe.model.set_value(row.doctype, row.name, 'target_amount', 0);
                    frappe.model.set_value(row.doctype, row.name, 'contribution_', 0);
                });
                frm.refresh_field('monthly_targets');
                calculate_total_target(frm);
                frappe.show_alert({
                    message: __('All targets cleared'),
                    indicator: 'info'
                });
            }
        }
    );
}

function suggest_next_month(frm, cdt, cdn) {
    let row = locals[cdt][cdn];
    if (row.month) return;
    
    let existing_months = (frm.doc.monthly_targets || [])
        .map(r => r.month)
        .filter(m => m);
    
    let all_months = ['April', 'May', 'June', 'July', 'August', 'September', 
                     'October', 'November', 'December', 'January', 'February', 'March'];
    
    for (let month of all_months) {
        if (!existing_months.includes(month)) {
            frappe.model.set_value(cdt, cdn, 'month', month);
            break;
        }
    }
}

function load_previous_targets(frm) {
    if (!frm.doc.sales_person) return;
    
    frappe.call({
        method: 'frappe.client.get_list',
        args: {
            doctype: 'Sales Person Target',
            filters: {
                sales_person: frm.doc.sales_person
            },
            fields: ['custom_financial_year', 'total_target'],
            limit_page_length: 3,
            order_by: 'custom_financial_year desc'
        },
        callback: function(r) {
            if (r.message && r.message.length > 0) {
                let html = '<div class="small text-muted">Previous Targets:<br>';
                r.message.forEach(t => {
                    html += `${t.custom_financial_year}: ${format_currency(t.total_target)}<br>`;
                });
                html += '</div>';
                
                frm.set_intro(html);
            }
        }
    });
}

function load_fy_details(frm) {
    if (!frm.doc.custom_financial_year) return;
    
    let fy = frm.doc.custom_financial_year;
    let start_year = parseInt(fy.split('-')[0]);
    
    let start_date = `${start_year}-04-01`;
    let end_date = `${start_year+1}-03-31`;
    
    frm.set_intro(__('Financial Year: {0} to {1}', [start_date, end_date]));
}

function check_previous_year_target(frm) {
    if (frm.is_new() && frm.doc.sales_person) {
        let today = new Date();
        let year = today.getFullYear();
        let month = today.getMonth() + 1;
        
        let prev_fy;
        if (month >= 4) {
            prev_fy = `${year-1}-${String(year).slice(-2)}`;
        } else {
            prev_fy = `${year-2}-${String(year-1).slice(-2)}`;
        }
        
        frappe.call({
            method: 'frappe.client.get_list',
            args: {
                doctype: 'Sales Person Target',
                filters: {
                    sales_person: frm.doc.sales_person,
                    custom_financial_year: prev_fy
                },
                fields: ['name']
            },
            callback: function(r) {
                if (r.message && r.message.length > 0) {
                    frappe.db.get_value('Sales Person Target', r.message[0].name, 'total_target', (val) => {
                        if (val && val.total_target) {
                            frappe.show_alert({
                                message: __('Previous year target: {0}', [format_currency(val.total_target)]),
                                indicator: 'blue'
                            }, 8);
                        }
                    });
                }
            }
        });
    }
}

function show_summary(frm) {
    if (!frm.doc.monthly_targets || frm.doc.monthly_targets.length === 0) {
        frappe.msgprint(__('No data to show'));
        return;
    }
    
    let total = frm.doc.total_target;
    let months = frm.doc.monthly_targets;
    
    // Calculate quarterly totals
    let q1 = months.filter(m => ['April','May','June'].includes(m.month))
                   .reduce((sum, m) => sum + m.target_amount, 0);
    let q2 = months.filter(m => ['July','August','September'].includes(m.month))
                   .reduce((sum, m) => sum + m.target_amount, 0);
    let q3 = months.filter(m => ['October','November','December'].includes(m.month))
                   .reduce((sum, m) => sum + m.target_amount, 0);
    let q4 = months.filter(m => ['January','February','March'].includes(m.month))
                   .reduce((sum, m) => sum + m.target_amount, 0);
    
    // Find highest and lowest months
    let max_month = months.reduce((max, m) => m.target_amount > max.target_amount ? m : max, months[0]);
    let min_month = months.reduce((min, m) => m.target_amount < min.target_amount ? m : min, months[0]);
    
    let html = `
        <table class="table table-bordered">
            <tr><th colspan="2">Target Summary</th></tr>
            <tr><td>Total Annual Target</td><td>${format_currency(total)}</td></tr>
            <tr><td>Number of Months</td><td>${months.length}</td></tr>
            <tr><td>Monthly Average</td><td>${format_currency(total / months.length)}</td></tr>
            <tr><td>Highest Month</td><td>${max_month.month}: ${format_currency(max_month.target_amount)}</td></tr>
            <tr><td>Lowest Month</td><td>${min_month.month}: ${format_currency(min_month.target_amount)}</td></tr>
            <tr><th colspan="2">Quarterly Breakdown</th></tr>
            <tr><td>Q1 (Apr-Jun)</td><td>${format_currency(q1)} (${((q1/total)*100).toFixed(1)}%)</td></tr>
            <tr><td>Q2 (Jul-Sep)</td><td>${format_currency(q2)} (${((q2/total)*100).toFixed(1)}%)</td></tr>
            <tr><td>Q3 (Oct-Dec)</td><td>${format_currency(q3)} (${((q3/total)*100).toFixed(1)}%)</td></tr>
            <tr><td>Q4 (Jan-Mar)</td><td>${format_currency(q4)} (${((q4/total)*100).toFixed(1)}%)</td></tr>
        </table>
    `;
    
    frappe.msgprint({
        title: __('Target Summary'),
        message: html,
        wide: true
    });
}

// ========== UTILITY FUNCTIONS ==========
function format_currency(amount) {
    if (!amount) return '₹0';
    return '₹' + amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}