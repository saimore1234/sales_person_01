from __future__ import unicode_literals
import frappe
from frappe.model.document import Document
from frappe import _
from frappe.utils import flt

class SalesPersonTarget(Document):
    def validate(self):
        self.validate_sales_person()
        self.validate_custom_financial_year()
        self.validate_duplicate_entry()
        self.set_newname()
        self.calculate_total_target()
        self.validate_contribution()
        self.validate_months()
    
    def set_newname(self):
        """Set the __newname field automatically"""
        if self.sales_person and self.custom_financial_year:
            self.__newname = f"{self.sales_person}-{self.custom_financial_year}"
        elif self.sales_person:
            self.__newname = self.sales_person
        elif self.custom_financial_year:
            self.__newname = self.custom_financial_year
        else:
            self.__newname = "New-Target"
    
    def validate_sales_person(self):
        """Validate if sales person exists"""
        if self.sales_person and not frappe.db.exists("Sales Person", self.sales_person):
            frappe.throw(_("Sales Person {0} does not exist").format(self.sales_person))
    
    def validate_custom_financial_year(self):
        """Validate financial year is selected"""
        if not self.custom_financial_year:
            frappe.throw(_("Please select a Financial Year"))
    
    def validate_duplicate_entry(self):
        """Check if target already exists for this sales person and financial year"""
        if self.is_new() and self.sales_person and self.custom_financial_year:
            existing = frappe.db.exists("Sales Person Target", {
                "sales_person": self.sales_person,
                "custom_financial_year": self.custom_financial_year,
                "name": ["!=", self.name]
            })
            
            if existing:
                frappe.throw(_("Target already exists for {0} for Financial Year {1}").format(
                    self.sales_person, self.custom_financial_year))
    
    def calculate_total_target(self):
        """Calculate total target from monthly targets"""
        total = 0
        if self.get("monthly_targets"):
            for row in self.monthly_targets:
                total += flt(row.target_amount)
        self.total_target = total
        return total
    
    def validate_contribution(self):
        """Validate that total contribution percentage equals 100%"""
        if self.get("monthly_targets") and len(self.monthly_targets) > 0:
            total_contribution = sum(flt(row.contribution_) for row in self.monthly_targets)
            
            if abs(total_contribution - 100) > 0.01:
                frappe.throw(_("Total contribution must be 100%. Current total: {0}%").format(
                    total_contribution))
    
    def validate_months(self):
        """Validate that no month is repeated"""
        if self.get("monthly_targets"):
            months = []
            for row in self.monthly_targets:
                if row.month:
                    if row.month in months:
                        frappe.throw(_("Month {0} is already added").format(row.month))
                    months.append(row.month)


@frappe.whitelist()
def get_target_for_financial_year(sales_person, custom_financial_year):
    """Get target for a sales person for a specific financial year"""
    target = frappe.db.get_value(
        "Sales Person Target",
        {"sales_person": sales_person, "custom_financial_year": custom_financial_year},
        "name"
    )
    
    if target:
        doc = frappe.get_doc("Sales Person Target", target)
        return {
            "name": doc.name,
            "total_target": doc.total_target,
            "monthly_targets": doc.monthly_targets
        }
    
    return None


@frappe.whitelist()
def get_all_targets_for_sales_person(sales_person):
    """Get all targets for a sales person across years"""
    targets = frappe.get_all(
        "Sales Person Target",
        filters={"sales_person": sales_person},
        fields=["name", "custom_financial_year", "total_target"],
        order_by="custom_financial_year DESC"
    )
    
    return targets